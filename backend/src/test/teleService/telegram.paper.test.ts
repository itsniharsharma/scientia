import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../modules/papers/papers.service', () => ({
  listPapers: vi.fn(),
  getPictureSlots: vi.fn(),
}));
vi.mock('../../teleService/services/paper-image.service', () => ({
  paperImageService: { save: vi.fn() },
}));
vi.mock('../../teleService/telegram/telegram.adapter', () => ({
  telegramAdapter: { download: vi.fn(async () => 'stream') },
}));
vi.mock('../../teleService/telegram/telegram.session', () => ({ setSession: vi.fn() }));
vi.mock('../../teleService/telegram/telegram.rate-limit', () => ({
  checkUploadRateLimit: vi.fn(async () => ({ allowed: true, resetInSeconds: 0 })),
}));

import { listPapers, getPictureSlots } from '../../modules/papers/papers.service';
import { paperImageService } from '../../teleService/services/paper-image.service';
import { UploadCloudinaryError } from '../../teleService/errors';
import {
  handlePaperCommand,
  handlePaperCallback,
  handlePaperPhoto,
  handlePaperText,
  cancelPaperStep,
  inPaperMode,
  clearPaperMode,
} from '../../teleService/telegram/telegram.paper';
import type { BotContext } from '../../teleService/telegram/telegram.types';

const mock = <T>(fn: T) => fn as unknown as ReturnType<typeof vi.fn>;

type FakeCtx = BotContext & { replies: string[]; buttons: () => string[] };

function fakeCtx(): FakeCtx {
  const replies: string[] = [];
  let lastMarkup: { inline_keyboard?: { callback_data: string }[][] } | undefined;
  const say = vi.fn(async (text: string, extra?: { reply_markup?: typeof lastMarkup }) => {
    replies.push(text);
    lastMarkup = extra?.reply_markup;
  });
  return {
    session: { teacherId: 't1' },
    from: { id: 42 },
    message: undefined,
    reply: say,
    editMessageText: say,
    replies,
    buttons: () => (lastMarkup?.inline_keyboard ?? []).flat().map((b) => b.callback_data),
  } as unknown as FakeCtx;
}

const slots = (q7Filled = false) => ({
  name: 'Unit Test 1',
  slots: [
    { id: 'pq-7', number: 7, filled: q7Filled, summary: q7Filled ? 'single correct · C' : null },
    { id: 'pq-15', number: 15, filled: false, summary: null },
  ],
});

// Telegraf types ctx.message as read-only; the fake context is a plain object.
const sendPhoto = (ctx: BotContext) =>
  Object.assign(ctx, { message: { photo: [{ file_id: 'small', file_unique_id: 's' }, { file_id: 'large', file_unique_id: 'l' }] } });
const sendText = (ctx: BotContext, text: string) => Object.assign(ctx, { message: { text } });

async function upToPhoto(ctx: FakeCtx) {
  await handlePaperCallback(ctx, 'ppr_sel:p1');
  await handlePaperCallback(ctx, 'ppr_q:pq-7');
  sendPhoto(ctx);
  await handlePaperPhoto(ctx);
}

describe('/paper', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mock(listPapers).mockResolvedValue([
      { id: 'p1', name: 'Unit Test 1', pictureQuestions: 2, pendingImages: [7, 15] },
      { id: 'p2', name: 'All text', pictureQuestions: 0, pendingImages: [] },
    ]);
    mock(getPictureSlots).mockResolvedValue(slots());
    mock(paperImageService.save).mockResolvedValue('https://img/7.webp');
  });

  it('pick test → Q7 → photo → type → answer → save', async () => {
    const ctx = fakeCtx();

    await handlePaperCommand(ctx);
    expect(ctx.buttons()).toContain('ppr_sel:p1');
    expect(ctx.buttons()).not.toContain('ppr_sel:p2'); // no picture questions

    await handlePaperCallback(ctx, 'ppr_sel:p1');
    expect(inPaperMode(ctx.session)).toBe(true);
    expect(ctx.replies.at(-1)).toContain('Picture questions still missing: <b>Q7, Q15</b>');
    expect(ctx.buttons()).toEqual(expect.arrayContaining(['ppr_q:pq-7', 'ppr_q:pq-15']));

    await handlePaperCallback(ctx, 'ppr_q:pq-7');
    expect(ctx.session).toMatchObject({ paperQuestionId: 'pq-7', paperQuestionNumber: 7, step: 'PAPER_AWAITING_PHOTO' });

    sendPhoto(ctx);
    await handlePaperPhoto(ctx);
    expect(ctx.session).toMatchObject({ step: 'PAPER_AWAITING_TYPE', fileId: 'large' });
    expect(ctx.buttons()).toEqual(['ppr_typ:SINGLE', 'ppr_typ:MULTI', 'ppr_typ:INTEGER', 'ppr_typ:TRUE_FALSE', 'ppr_cancel']);

    await handlePaperCallback(ctx, 'ppr_typ:MULTI');
    expect(ctx.session).toMatchObject({ step: 'PAPER_AWAITING_ANSWER', questionType: 'MULTI' });

    sendText(ctx, 'AX');
    await handlePaperText(ctx);
    expect(ctx.replies.at(-1)).toContain('Invalid answer format');
    expect(ctx.session.step).toBe('PAPER_AWAITING_ANSWER');

    sendText(ctx, '31');
    await handlePaperText(ctx);
    expect(ctx.session).toMatchObject({ step: 'PAPER_CONFIRMING', correctAnswer: 'AC' });
    expect(ctx.replies.at(-1)).toContain('Q7');
    expect(ctx.buttons()).toEqual(['ppr_save', 'ppr_cancel']);

    mock(getPictureSlots).mockResolvedValue(slots(true));
    await handlePaperCallback(ctx, 'ppr_save');
    const saved = mock(paperImageService.save).mock.calls[0][0];
    expect(saved).toMatchObject({ paperId: 'p1', paperQuestionId: 'pq-7', teacherId: 't1', imageStream: 'stream' });
    expect(saved.content.questionType).toBe('MULTI_CHOICE');
    expect(saved.content.optionsJson.filter((o: { isCorrect: boolean }) => o.isCorrect).map((o: { position: number }) => o.position)).toEqual([1, 3]);
    expect(ctx.replies).toContain('✅ <b>Q7 saved.</b>');
    expect(ctx.replies.at(-1)).toContain('Picture questions still missing: <b>Q15</b>');
    // Still on the same paper, ready for the next question.
    expect(ctx.session).toMatchObject({ paperId: 'p1', step: undefined });
    for (const k of ['paperQuestionId', 'fileId', 'questionType', 'correctAnswer'] as const) {
      expect(ctx.session[k]).toBeUndefined();
    }
  });

  it('a photo sent before choosing a question is not used', async () => {
    const ctx = fakeCtx();
    await handlePaperCallback(ctx, 'ppr_sel:p1');
    sendPhoto(ctx);
    await handlePaperPhoto(ctx);
    expect(ctx.replies.at(-1)).toContain('First tap the question');
    expect(ctx.session.step).toBeUndefined();
    await handlePaperCallback(ctx, 'ppr_save');
    expect(paperImageService.save).not.toHaveBeenCalled();
  });

  it('cannot save before the type and answer are given', async () => {
    const ctx = fakeCtx();
    await upToPhoto(ctx);
    await handlePaperCallback(ctx, 'ppr_save');
    expect(paperImageService.save).not.toHaveBeenCalled();
    sendText(ctx, 'B');
    await handlePaperText(ctx);
    expect(ctx.replies.at(-1)).toContain('Select the question type');
  });

  it('retries a storage failure once, then asks only for the photo again', async () => {
    const ctx = fakeCtx();
    await upToPhoto(ctx);
    await handlePaperCallback(ctx, 'ppr_typ:INTEGER');
    sendText(ctx, '-4');
    await handlePaperText(ctx);

    mock(paperImageService.save).mockRejectedValue(new UploadCloudinaryError('down'));
    await handlePaperCallback(ctx, 'ppr_save');
    expect(paperImageService.save).toHaveBeenCalledTimes(2);
    expect(ctx.replies.at(-1)).toContain('Q7 not saved');
    expect(ctx.session).toMatchObject({
      step: 'PAPER_AWAITING_PHOTO', paperQuestionId: 'pq-7', questionType: 'INTEGER', correctAnswer: '-4',
    });
    expect(ctx.session.fileId).toBeUndefined();
  }, 10_000);

  it('/cancel drops the question; leaving returns photos to the question bank', async () => {
    const ctx = fakeCtx();
    await upToPhoto(ctx);
    await handlePaperCallback(ctx, 'ppr_typ:SINGLE');
    await cancelPaperStep(ctx);
    expect(ctx.session.paperQuestionId).toBeUndefined();
    expect(ctx.session.questionType).toBeUndefined();
    expect(ctx.session.step).toBeUndefined();
    expect(ctx.session.paperId).toBe('p1');

    sendText(ctx, 'hello');
    await handlePaperText(ctx);
    expect(ctx.replies.at(-1)).toContain('Tap a question');

    await handlePaperCallback(ctx, 'ppr_exit');
    expect(inPaperMode(ctx.session)).toBe(false);
    expect(clearPaperMode({ teacherId: 't1', topicId: 'top', paperId: 'p1' })).toEqual({ teacherId: 't1', topicId: 'top', step: undefined });
  });

  it('will not start while a question-bank upload is half done', async () => {
    const ctx = fakeCtx();
    ctx.session.step = 'AWAITING_ANSWER';
    await handlePaperCommand(ctx);
    expect(ctx.replies.at(-1)).toContain('Finish or /cancel');
    expect(listPapers).not.toHaveBeenCalled();
  });
});
