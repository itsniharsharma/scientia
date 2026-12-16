import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../../lib/redis', () => ({ redis: null })); // photos use the in-memory store
vi.mock('../../modules/papers/papers.service', () => ({ listPapers: vi.fn(), getPictureSlots: vi.fn() }));
vi.mock('../../modules/tests/tests.service', () => ({ addPictureQuestions: vi.fn() }));
vi.mock('../../teleService/services/test-image.service', () => ({
  testImageService: { upload: vi.fn(), removeAll: vi.fn() },
}));
vi.mock('../../teleService/telegram/telegram.adapter', () => ({
  telegramAdapter: { download: vi.fn(async () => 'stream') },
}));
vi.mock('../../teleService/telegram/telegram.rate-limit', () => ({
  checkUploadRateLimit: vi.fn(async () => ({ allowed: true, resetInSeconds: 0 })),
}));
vi.mock('../../teleService/telegram/telegram.catalog', () => ({
  getTeacherSchools: vi.fn(),
  getSchoolBatches: vi.fn(),
  getBatchTests: vi.fn(),
  getTeacherTest: vi.fn(),
}));
vi.mock('../../teleService/telegram/telegram.session', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  setSession: vi.fn(),
}));

import { getTeacherSchools, getSchoolBatches, getBatchTests, getTeacherTest } from '../../teleService/telegram/telegram.catalog';
import { addPictureQuestions } from '../../modules/tests/tests.service';
import { testImageService } from '../../teleService/services/test-image.service';
import { UnprocessableError } from '../../shared/errors';
import { UploadCloudinaryError } from '../../teleService/errors';
import {
  handleTestCommand,
  handleTestCallback,
  handleTestPhoto,
  handleTestText,
  cancelTestStep,
  inTestMode,
  ACK_DELAY_MS,
} from '../../teleService/telegram/telegram.test-upload';
import type { BotContext } from '../../teleService/telegram/telegram.types';

const mock = <T>(fn: T) => fn as unknown as ReturnType<typeof vi.fn>;

type FakeCtx = BotContext & { replies: string[]; buttons: () => string[] };

let userSeq = 100;
function fakeCtx(): FakeCtx {
  const replies: string[] = [];
  let lastMarkup: { inline_keyboard?: { callback_data: string }[][] } | undefined;
  const say = vi.fn(async (text: string, extra?: { reply_markup?: typeof lastMarkup }) => {
    replies.push(text);
    lastMarkup = extra?.reply_markup;
  });
  return {
    session: { teacherId: 't1' },
    from: { id: userSeq++ }, // own photo store per test
    chat: { id: 1 },
    message: undefined,
    reply: say,
    editMessageText: say,
    telegram: { sendMessage: vi.fn(async (_chat: number, text: string) => { replies.push(text); }) },
    replies,
    buttons: () => (lastMarkup?.inline_keyboard ?? []).flat().map((b) => b.callback_data),
  } as unknown as FakeCtx;
}

const test1 = (over: object = {}) => ({
  id: 'test-1', name: 'JEE PT-6', batchId: 'b1', scheduledAt: new Date(), questionCount: 25, locked: false,
  sections: ['Chemistry'], ...over,
});

/** An album: n photos, one update each, sent at once. */
async function sendAlbum(ctx: FakeCtx, n: number, firstMessageId = 500) {
  await Promise.all(
    Array.from({ length: n }, (_, i) => {
      Object.assign(ctx, { message: { message_id: firstMessageId + i } });
      return handleTestPhoto(ctx, { fileId: `f${firstMessageId + i}`, fileUniqueId: `u${firstMessageId + i}` });
    }),
  );
}
const sendText = (ctx: BotContext, text: string) => Object.assign(ctx, { message: { text } });

async function upToTest(ctx: FakeCtx) {
  await handleTestCommand(ctx);
  await handleTestCallback(ctx, 'tq_bat:b1');
  await handleTestCallback(ctx, 'tq_tst:test-1');
}

describe('/test', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    mock(getTeacherSchools).mockResolvedValue([{ id: 'org1', name: 'Scientia' }]);
    mock(getSchoolBatches).mockResolvedValue([{ id: 'b1', name: 'JEE 2027' }]);
    mock(getBatchTests).mockResolvedValue([test1(), { ...test1(), id: 'test-0', name: 'PT-5', locked: true }]);
    mock(getTeacherTest).mockResolvedValue(test1());
    let n = 0;
    mock(testImageService.upload).mockImplementation(async () => ({ url: `https://img/${++n}.webp`, publicId: `p${n}` }));
    mock(addPictureQuestions).mockResolvedValue({ first: 26, last: 30, total: 30 });
  });
  afterEach(() => vi.useRealTimers());

  it('school → batch → test → album → answers → save', async () => {
    const ctx = fakeCtx();

    await handleTestCommand(ctx);
    expect(inTestMode(ctx.session)).toBe(true);
    // One school: picked automatically, straight to its batches.
    expect(ctx.session).toMatchObject({ tqSchoolId: 'org1' });
    expect(ctx.buttons()).toContain('tq_bat:b1');

    await handleTestCallback(ctx, 'tq_bat:b1');
    expect(ctx.buttons()).toEqual(expect.arrayContaining(['tq_tst:test-1', 'tq_tst:test-0']));
    expect(ctx.replies.at(-1)).toContain('Select the test');

    await handleTestCallback(ctx, 'tq_tst:test-1');
    expect(ctx.session).toMatchObject({ tqTestId: 'test-1', tqSection: 'Chemistry', step: 'TEST_COLLECTING' });
    expect(ctx.replies.at(-1)).toContain('new ones start at <b>Q26</b>');

    // Five photos sent as one album, delivered out of order.
    await sendAlbum(ctx, 2, 503);
    await sendAlbum(ctx, 3, 500);
    await vi.advanceTimersByTimeAsync(ACK_DELAY_MS + 10);
    const acks = ctx.replies.filter((r) => r.includes('ready for'));
    expect(acks).toHaveLength(1); // one reply for the whole album
    expect(acks[0]).toContain('5 photos</b> ready for <b>JEE PT-6</b> → Q26–Q30');

    sendText(ctx, 'A\nB\nC D');
    await handleTestText(ctx);
    expect(ctx.replies.at(-1)).toContain('3 of 5 answers in');

    sendText(ctx, '23\nC D B');
    await handleTestText(ctx);
    const preview = ctx.replies.at(-1)!;
    expect(preview).toContain('Q26–Q30');
    expect(preview).toMatch(/Q28\s+C D\s+multi/);
    expect(preview).toMatch(/Q29\s+23\s+integer/);
    expect(ctx.buttons()).toEqual(['tq_save', 'tq_redo', 'tq_reset']);

    await handleTestCallback(ctx, 'tq_save');
    const [testId, teacherId, questions] = mock(addPictureQuestions).mock.calls[0];
    expect([testId, teacherId]).toEqual(['test-1', 't1']);
    expect(questions).toHaveLength(5);
    // Photos in the order they were sent, each with its own answer.
    const upload = mock(testImageService.upload);
    expect(upload).toHaveBeenCalledTimes(5);
    expect(questions.map((q: { questionType: string }) => q.questionType)).toEqual([
      'SINGLE_CHOICE', 'SINGLE_CHOICE', 'MULTI_CHOICE', 'INTEGER', 'MULTI_CHOICE',
    ]);
    const correct = (q: { optionsJson: { position: number; isCorrect: boolean }[] }) =>
      q.optionsJson.filter((o) => o.isCorrect).map((o) => o.position);
    expect(correct(questions[2])).toEqual([3, 4]);
    expect(correct(questions[4])).toEqual([2, 3, 4]);
    expect(questions[3].correctAnswerJson).toEqual({ type: 'integer', value: 23 });
    expect(questions.every((q: { section: string }) => q.section === 'Chemistry')).toBe(true);

    expect(ctx.replies.at(-1)).toContain('5 questions added</b> to JEE PT-6 — Q26–Q30 (30 in total)');
    expect(ctx.session).toMatchObject({ step: 'TEST_COLLECTING', tqTestId: 'test-1' });
    expect(ctx.session.tqAnswers).toBeUndefined();

    // Nothing left over: the next round starts from zero.
    sendText(ctx, 'A');
    await handleTestText(ctx);
    expect(ctx.replies.at(-1)).toContain('Send the question photos first');
  });

  it('the same photo twice counts once (webhook retries, double sends)', async () => {
    const ctx = fakeCtx();
    await upToTest(ctx);
    await sendAlbum(ctx, 2, 500);
    Object.assign(ctx, { message: { message_id: 999 } });
    await handleTestPhoto(ctx, { fileId: 'again', fileUniqueId: 'u500' });
    sendText(ctx, 'A\nB');
    await handleTestText(ctx);
    expect(ctx.buttons()).toContain('tq_save');
  });

  it('a bad answer rejects the message; too many answers are refused', async () => {
    const ctx = fakeCtx();
    await upToTest(ctx);
    await sendAlbum(ctx, 2);

    sendText(ctx, 'A\nE');
    await handleTestText(ctx);
    expect(ctx.replies.at(-1)).toContain('Answer 2 "E"');
    expect(ctx.session.tqAnswers).toBeUndefined();

    sendText(ctx, 'A\nB\nC');
    await handleTestText(ctx);
    expect(ctx.replies.at(-1)).toContain('Too many answers');
    expect(ctx.session.tqAnswers).toBeUndefined();

    await handleTestCallback(ctx, 'tq_save');
    expect(addPictureQuestions).not.toHaveBeenCalled();
  });

  it('retype answers keeps the photos; start over drops both', async () => {
    const ctx = fakeCtx();
    await upToTest(ctx);
    await sendAlbum(ctx, 2);
    sendText(ctx, 'A\nB');
    await handleTestText(ctx);

    await handleTestCallback(ctx, 'tq_redo');
    expect(ctx.session.tqAnswers).toBeUndefined();
    expect(ctx.replies.at(-1)).toContain('Type all 2 answers again');

    await handleTestCallback(ctx, 'tq_reset');
    sendText(ctx, 'A\nB');
    await handleTestText(ctx);
    expect(ctx.replies.at(-1)).toContain('Send the question photos first');
  });

  it('a failed upload saves nothing, removes the uploaded images and keeps everything for a retry', async () => {
    const ctx = fakeCtx();
    await upToTest(ctx);
    await sendAlbum(ctx, 3);
    await vi.advanceTimersByTimeAsync(ACK_DELAY_MS + 10); // the album's reply goes out first
    sendText(ctx, 'A\nB\nC');
    await handleTestText(ctx);

    mock(testImageService.upload).mockImplementation(async (_t: string) => {
      throw new UploadCloudinaryError('down');
    });
    const saving = handleTestCallback(ctx, 'tq_save');
    await vi.runAllTimersAsync();
    await saving;

    expect(addPictureQuestions).not.toHaveBeenCalled();
    expect(testImageService.removeAll).toHaveBeenCalled();
    expect(ctx.replies.at(-1)).toContain('Nothing was saved');
    expect(ctx.session.step).toBe('TEST_COLLECTING');
    expect(ctx.session.tqAnswers).toHaveLength(3);
    expect(ctx.buttons()).toContain('tq_save');
  });

  it('a test a student has started is refused, before and during saving', async () => {
    const ctx = fakeCtx();
    await handleTestCommand(ctx);
    await handleTestCallback(ctx, 'tq_bat:b1');
    mock(getTeacherTest).mockResolvedValueOnce(test1({ locked: true }));
    await handleTestCallback(ctx, 'tq_tst:test-1');
    expect(ctx.session.tqTestId).toBeUndefined();
    expect(ctx.replies.at(-1)).toContain('Students have already started');

    await handleTestCallback(ctx, 'tq_tst:test-1');
    await sendAlbum(ctx, 1);
    sendText(ctx, '7');
    await handleTestText(ctx);
    mock(addPictureQuestions).mockRejectedValueOnce(new UnprocessableError('Students have already started this test.'));
    await handleTestCallback(ctx, 'tq_save');
    expect(ctx.replies.at(-1)).toContain('Not saved.');
    expect(testImageService.removeAll).toHaveBeenCalledWith(['p1']);
  });

  it('asks for the section when the test has several', async () => {
    const ctx = fakeCtx();
    mock(getTeacherTest).mockResolvedValue(test1({ sections: ['Physics', 'Chemistry', 'Maths'] }));
    await handleTestCommand(ctx);
    await handleTestCallback(ctx, 'tq_bat:b1');
    await handleTestCallback(ctx, 'tq_tst:test-1');
    expect(ctx.session.step).toBe('TEST_SECTION');
    expect(ctx.buttons()).toEqual(['tq_sec:0', 'tq_sec:1', 'tq_sec:2', 'tq_tests']);

    // Photos before the section is chosen are not taken.
    await sendAlbum(ctx, 2);
    expect(ctx.replies.filter((r) => r.includes('Pick the section'))).toHaveLength(1);

    await handleTestCallback(ctx, 'tq_sec:2');
    expect(ctx.session).toMatchObject({ tqSection: 'Maths', step: 'TEST_COLLECTING' });
  });

  it('/cancel clears what was collected; leaving returns photos to the question bank', async () => {
    const ctx = fakeCtx();
    await upToTest(ctx);
    await sendAlbum(ctx, 2);
    await cancelTestStep(ctx);
    sendText(ctx, 'A\nB');
    await handleTestText(ctx);
    expect(ctx.replies.at(-1)).toContain('Send the question photos first');

    await handleTestCallback(ctx, 'tq_exit');
    expect(inTestMode(ctx.session)).toBe(false);
    expect(ctx.session).toEqual({ teacherId: 't1' });
  });

  it('will not start while a question-bank upload is half done', async () => {
    const ctx = fakeCtx();
    ctx.session.step = 'AWAITING_ANSWER';
    await handleTestCommand(ctx);
    expect(ctx.replies.at(-1)).toContain('Finish or /cancel');
    expect(inTestMode(ctx.session)).toBe(false);
  });
});
