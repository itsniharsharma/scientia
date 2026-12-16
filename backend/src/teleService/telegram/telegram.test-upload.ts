/**
 * /test — adding photographed questions to a test.
 *
 *   /test → school → batch → test → send all the photos at once (an album
 *   from the gallery) → type the answers, one per line → Save
 *
 * Each question's type is read from its answer (telegram.answer-sheet.ts):
 * "A" single, "C D" multiple, "23" integer. The new questions go after the
 * test's last one, all in one transaction. While session.testMode is set,
 * photos go to the test, never to the question bank; /start leaves.
 */
import { randomUUID } from 'crypto';
import { Markup } from 'telegraf';
import type { BotContext, TelegramSession } from './telegram.types';
import { setSession, clearTestMode } from './telegram.session';
import { clearPaperMode, inPaperMode, isPaperStep } from './telegram.paper';
import {
  getTeacherSchools,
  getSchoolBatches,
  getBatchTests,
  getTeacherTest,
} from './telegram.catalog';
import { pushPhoto, countPhotos, listPhotos, clearPhotos, claimNotice, type StoredPhoto } from './telegram.test-photos';
import { parseAnswerSheet, showAnswer, shortTypeLabel, type SheetAnswer } from './telegram.answer-sheet';
import { telegramAdapter } from './telegram.adapter';
import { checkUploadRateLimit } from './telegram.rate-limit';
import { testImageService } from '../services/test-image.service';
import { addPictureQuestions } from '../../modules/tests/tests.service';
import { pictureQuestionContent } from '../../modules/papers/paper-file';
import { UnprocessableError } from '../../shared/errors';
import { logger } from '../../shared/logger';

const PAGE_SIZE = 8;
/** Photos per Save: five full albums. */
export const MAX_PHOTOS = 50;
/** Quiet time after the last photo of an album before the bot answers once. */
export const ACK_DELAY_MS = 1500;
const UPLOAD_CONCURRENCY = 3;

type Button = ReturnType<typeof Markup.button.callback>;

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const range = (first: number, last: number) => (first === last ? `Q${first}` : `Q${first}–Q${last}`);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function safeEdit(ctx: BotContext, text: string, extra?: any): Promise<void> {
  try {
    await ctx.editMessageText(text, extra);
  } catch {
    await ctx.reply(text, extra);
  }
}

const userIdOf = (ctx: BotContext) => ctx.from!.id.toString();

export const inTestMode = (session: TelegramSession) => !!session.testMode;

const ANSWER_HELP = [
  'Then type the answers, one per line, in the same order:',
  '<code>A',
  'C D',
  '23</code>',
  '• one letter → single correct',
  '• letters with a gap → multiple correct',
  '• a number → integer',
].join('\n');

// ── Keyboards ─────────────────────────────────────────────────────────────────

function listKeyboard(
  items: { id: string; label: string }[],
  page: number,
  selectPrefix: string,
  pagePrefix: string,
  footer: Button[],
) {
  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const p = Math.max(0, Math.min(page, totalPages - 1));
  const rows: Button[][] = items
    .slice(p * PAGE_SIZE, (p + 1) * PAGE_SIZE)
    .map((item) => [Markup.button.callback(item.label.slice(0, 60), `${selectPrefix}:${item.id}`)]);
  const nav: Button[] = [];
  if (p > 0) nav.push(Markup.button.callback('◀ Prev', `${pagePrefix}:${p - 1}`));
  if (p < totalPages - 1) nav.push(Markup.button.callback('Next ▶', `${pagePrefix}:${p + 1}`));
  if (nav.length) rows.push(nav);
  if (footer.length) rows.push(footer);
  return Markup.inlineKeyboard(rows);
}

const exitButton = () => Markup.button.callback('↩ Question bank', 'tq_exit');

function testKeyboard() {
  return Markup.inlineKeyboard([[Markup.button.callback('📄 Other tests', 'tq_tests'), exitButton()]]);
}

function confirmKeyboard(count: number) {
  return Markup.inlineKeyboard([
    [Markup.button.callback(`💾 Save ${plural(count, 'question')}`, 'tq_save')],
    [Markup.button.callback('✏️ Retype answers', 'tq_redo'), Markup.button.callback('🗑 Start over', 'tq_reset')],
  ]);
}

// ── Pickers: school → batch → test ────────────────────────────────────────────

async function showSchools(ctx: BotContext, how: 'reply' | 'edit', page = 0): Promise<void> {
  const schools = await getTeacherSchools(ctx.session.teacherId!);
  const send = how === 'edit' ? (t: string, e?: object) => safeEdit(ctx, t, e) : (t: string, e?: object) => ctx.reply(t, e);

  if (schools.length === 0) {
    await send('🏫 You are not part of any school yet. Join one on the website first.');
    return;
  }
  // One school: nothing to choose.
  if (schools.length === 1) {
    await selectSchool(ctx, schools[0].id, how);
    return;
  }
  await send('🏫 <b>Add questions to a test</b>\n\nSelect the school:', {
    parse_mode: 'HTML',
    reply_markup: listKeyboard(
      schools.map((s) => ({ id: s.id, label: s.name })),
      page, 'tq_sch', 'tq_pgs', [exitButton()],
    ).reply_markup,
  });
}

async function selectSchool(ctx: BotContext, schoolId: string, how: 'reply' | 'edit' = 'edit'): Promise<void> {
  const schools = await getTeacherSchools(ctx.session.teacherId!);
  const school = schools.find((s) => s.id === schoolId);
  if (!school) {
    await safeEdit(ctx, '⚠️ School not found. Send /test to start again.');
    return;
  }
  const { tqBatchId: _b, tqBatchName: _bn, ...rest } = leaveTest(ctx.session);
  ctx.session = { ...rest, testMode: true, tqSchoolId: school.id, tqSchoolName: school.name };
  await showBatches(ctx, how, 0, schools.length > 1);
}

async function showBatches(ctx: BotContext, how: 'reply' | 'edit', page = 0, canGoBack?: boolean): Promise<void> {
  const { teacherId, tqSchoolId, tqSchoolName } = ctx.session;
  if (!tqSchoolId) return showSchools(ctx, how);
  const back = canGoBack ?? (await getTeacherSchools(teacherId!)).length > 1;
  const batches = await getSchoolBatches(teacherId!, tqSchoolId);
  const footer = [...(back ? [Markup.button.callback('◀ Schools', 'tq_schools')] : []), exitButton()];
  const send = how === 'edit' ? (t: string, e: object) => safeEdit(ctx, t, e) : (t: string, e: object) => ctx.reply(t, e);

  await send(
    batches.length
      ? `🏫 <b>${escapeHtml(tqSchoolName!)}</b>\n\nSelect the batch:`
      : `🏫 <b>${escapeHtml(tqSchoolName!)}</b>\n\n📭 No batches yet. Create one on the website first.`,
    {
      parse_mode: 'HTML',
      reply_markup: listKeyboard(batches.map((b) => ({ id: b.id, label: b.name })), page, 'tq_bat', 'tq_pgb', footer)
        .reply_markup,
    },
  );
}

async function selectBatch(ctx: BotContext, batchId: string): Promise<void> {
  const { teacherId, tqSchoolId } = ctx.session;
  const batch = tqSchoolId ? (await getSchoolBatches(teacherId!, tqSchoolId)).find((b) => b.id === batchId) : undefined;
  if (!batch) {
    await safeEdit(ctx, '⚠️ Batch not found. Send /test to start again.');
    return;
  }
  ctx.session = { ...leaveTest(ctx.session), tqBatchId: batch.id, tqBatchName: batch.name };
  await showTests(ctx, 'edit');
}

async function showTests(ctx: BotContext, how: 'reply' | 'edit', page = 0, lead?: string): Promise<void> {
  const { teacherId, tqBatchId, tqBatchName } = ctx.session;
  if (!tqBatchId) return showBatches(ctx, how);
  const tests = await getBatchTests(teacherId!, tqBatchId);
  const send = how === 'edit' ? (t: string, e: object) => safeEdit(ctx, t, e) : (t: string, e: object) => ctx.reply(t, e);

  const head = `${lead ? `${lead}\n\n` : ''}👥 <b>${escapeHtml(tqBatchName!)}</b>\n\n`;
  await send(
    tests.length
      ? `${head}Select the test:\n<i>🔒 = students have started; questions can no longer be added</i>`
      : `${head}📭 No tests in this batch yet. Create one on the website from the batch page.`,
    {
      parse_mode: 'HTML',
      reply_markup: listKeyboard(
        tests.map((t) => ({ id: t.id, label: `${t.locked ? '🔒 ' : ''}${t.name} · ${t.questionCount} Q` })),
        page, 'tq_tst', 'tq_pgt',
        [Markup.button.callback('◀ Batches', 'tq_batches'), exitButton()],
      ).reply_markup,
    },
  );
}

/** Drops the chosen test and what was collected for it; keeps school / batch. */
function leaveTest(session: TelegramSession): TelegramSession {
  const { tqTestId: _t, tqTestName: _tn, tqSection: _s, tqAnswers: _a, ...rest } = session;
  return { ...rest, step: rest.step?.startsWith('TEST_') ? undefined : rest.step };
}

async function selectTest(ctx: BotContext, testId: string): Promise<void> {
  const test = await getTeacherTest(ctx.session.teacherId!, testId);
  if (!test || test.batchId !== ctx.session.tqBatchId) {
    await safeEdit(ctx, '⚠️ Test not found. Send /test to start again.');
    return;
  }
  if (test.locked) {
    await showTests(
      ctx, 'edit', 0,
      `🔒 Students have already started <b>${escapeHtml(test.name)}</b>, so questions can no longer be added to it.`,
    );
    return;
  }

  // A fresh start on this test: nothing collected earlier carries over.
  await clearPhotos(userIdOf(ctx), test.id);
  ctx.session = { ...leaveTest(ctx.session), tqTestId: test.id, tqTestName: test.name };

  if (test.sections.length > 1) {
    ctx.session.step = 'TEST_SECTION';
    await safeEdit(ctx, `📄 <b>${escapeHtml(test.name)}</b>\n\nWhich section do the new questions belong to?`, {
      parse_mode: 'HTML',
      reply_markup: Markup.inlineKeyboard([
        ...test.sections.map((s, i) => [Markup.button.callback(s.slice(0, 60), `tq_sec:${i}`)]),
        [Markup.button.callback('◀ Tests', 'tq_tests')],
      ]).reply_markup,
    });
    return;
  }
  ctx.session.tqSection = test.sections[0];
  await startCollecting(ctx, test.questionCount);
}

async function selectSection(ctx: BotContext, index: number): Promise<void> {
  const { teacherId, tqTestId } = ctx.session;
  const test = tqTestId ? await getTeacherTest(teacherId!, tqTestId) : null;
  const section = test?.sections[index];
  if (!test || !section) {
    await safeEdit(ctx, '⚠️ Section not found. Send /test to start again.');
    return;
  }
  ctx.session.tqSection = section;
  await startCollecting(ctx, test.questionCount);
}

async function startCollecting(ctx: BotContext, questionCount: number): Promise<void> {
  ctx.session.step = 'TEST_COLLECTING';
  const { tqTestName, tqBatchName, tqSection } = ctx.session;
  await safeEdit(
    ctx,
    [
      `📄 <b>${escapeHtml(tqTestName!)}</b> · ${escapeHtml(tqBatchName!)}${tqSection ? ` · ${escapeHtml(tqSection)}` : ''}`,
      `It has ${plural(questionCount, 'question')}; new ones start at <b>Q${questionCount + 1}</b>.`,
      '',
      '📸 Send the question photos — select them all in the gallery and send them in one go.',
      ANSWER_HELP,
    ].join('\n'),
    { parse_mode: 'HTML', reply_markup: testKeyboard().reply_markup },
  );
}

// ── Commands and messages ─────────────────────────────────────────────────────

export async function handleTestCommand(ctx: BotContext): Promise<void> {
  const { step } = ctx.session;
  if (step === 'TEST_SAVING' || step === 'PAPER_UPLOADING') {
    await ctx.reply('⏳ Still saving. Please wait until it is done.');
    return;
  }
  if (step && !step.startsWith('TEST_') && !isPaperStep(ctx.session)) {
    await ctx.reply('⏳ Finish or /cancel the current upload first.');
    return;
  }
  if (inPaperMode(ctx.session)) ctx.session = clearPaperMode(ctx.session);
  ctx.session = { ...clearTestMode(ctx.session), testMode: true };
  await showSchools(ctx, 'reply');
}

/** A photo (or image file) sent in /test mode. */
export async function handleTestPhoto(ctx: BotContext, photo: Omit<StoredPhoto, 'messageId'>): Promise<void> {
  const userId = userIdOf(ctx);
  const { step, tqTestId } = ctx.session;

  // An album is many updates: say each thing once, not once per photo.
  if (step === 'TEST_SAVING') {
    if (await claimNotice(userId, 'saving')) await ctx.reply('⏳ Still saving the previous questions. Send these again once it is done.');
    return;
  }
  if (!tqTestId || step !== 'TEST_COLLECTING') {
    if (await claimNotice(userId, 'pick')) {
      await ctx.reply(step === 'TEST_SECTION' ? '👆 Pick the section above first, then send the photos again.' : '👆 Pick the test first, then send the photos again.');
    }
    return;
  }
  if ((await countPhotos(userId, tqTestId)) >= MAX_PHOTOS) {
    if (await claimNotice(userId, 'full')) {
      await ctx.reply(`✋ Up to ${MAX_PHOTOS} photos at a time. Type their answers and save them, then send the rest.`);
    }
    return;
  }

  const messageId = ctx.message?.message_id ?? Date.now();
  const length = await pushPhoto(userId, tqTestId, { ...photo, messageId });

  // Answer once the album has finished arriving: only the update that added
  // the last photo still sees the same count when its timer fires.
  const chatId = ctx.chat!.id;
  const answers = ctx.session.tqAnswers ?? [];
  setTimeout(() => {
    void (async () => {
      if ((await countPhotos(userId, tqTestId)) !== length) return;
      await ctx.telegram.sendMessage(chatId, await photosStatus(ctx.session, userId, answers), { parse_mode: 'HTML' });
    })().catch((err: unknown) => {
      logger.warn('TELEGRAM_TEST_PHOTO_ACK_FAILED', { error: err instanceof Error ? err.message : String(err) });
    });
  }, ACK_DELAY_MS);
}

async function photosStatus(session: TelegramSession, userId: string, answers: SheetAnswer[]): Promise<string> {
  const { teacherId, tqTestId, tqTestName } = session;
  const [photos, test] = await Promise.all([listPhotos(userId, tqTestId!), getTeacherTest(teacherId!, tqTestId!)]);
  const start = (test?.questionCount ?? 0) + 1;
  const lines = [
    `📸 <b>${plural(photos.length, 'photo')}</b> ready for <b>${escapeHtml(tqTestName!)}</b> → ${range(start, start + photos.length - 1)}`,
    '',
  ];
  if (answers.length === 0) {
    lines.push('Send more photos, or type the answers now.', '', ANSWER_HELP.replace('Then type', 'Type'));
  } else if (answers.length < photos.length) {
    lines.push(`You have typed ${answers.length} answers; send the other ${photos.length - answers.length}.`);
  } else {
    lines.push('Every photo has its answer — press 💾 Save above.');
  }
  return lines.join('\n');
}

/** Text typed in /test mode: answers, or a nudge to the next step. */
export async function handleTestText(ctx: BotContext): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const text = ((ctx.message as any)?.text as string | undefined) ?? '';
  const { step, tqTestId } = ctx.session;

  if (step === 'TEST_SAVING') {
    await ctx.reply('⏳ Still saving the questions. Please wait.');
    return;
  }
  if (step === 'TEST_SECTION') {
    await ctx.reply('👆 Pick the section above, or /test to start again.');
    return;
  }
  if (!tqTestId || step !== 'TEST_COLLECTING') {
    await ctx.reply('👆 Pick a school, batch and test above, or send /test to start again.');
    return;
  }

  const photos = await listPhotos(userIdOf(ctx), tqTestId);
  if (photos.length === 0) {
    await ctx.reply('📸 Send the question photos first, then their answers.');
    return;
  }

  const sheet = parseAnswerSheet(text);
  if (!sheet.ok) {
    await ctx.reply(
      `❌ <b>Not added — please fix and send again:</b>\n\n${sheet.problems.map(escapeHtml).join('\n')}\n\n${ANSWER_HELP.replace('Then type', 'Type')}`,
      { parse_mode: 'HTML' },
    );
    return;
  }

  const answers = [...(ctx.session.tqAnswers ?? []), ...sheet.answers];
  if (answers.length > photos.length) {
    const had = ctx.session.tqAnswers?.length ?? 0;
    await ctx.reply(
      `❌ <b>Too many answers</b>: ${plural(photos.length, 'photo')}, but ${answers.length} answers` +
        `${had ? ` (${had} typed before + ${sheet.answers.length} now)` : ''}. These were not added.` +
        (had ? '\n\nTap ✏️ Retype answers to type them all again.' : ''),
      { parse_mode: 'HTML', reply_markup: had ? confirmKeyboard(photos.length).reply_markup : undefined },
    );
    return;
  }

  ctx.session.tqAnswers = answers;
  if (answers.length < photos.length) {
    await ctx.reply(
      `✅ ${answers.length} of ${photos.length} answers in. Send the other ${photos.length - answers.length}.`,
    );
    return;
  }
  await showPreview(ctx, answers);
}

async function showPreview(ctx: BotContext, answers: SheetAnswer[]): Promise<void> {
  const { teacherId, tqTestId, tqTestName, tqSection } = ctx.session;
  const test = await getTeacherTest(teacherId!, tqTestId!);
  const start = (test?.questionCount ?? 0) + 1;
  const rows = answers.map((a, i) => `Q${String(start + i).padEnd(4)} ${showAnswer(a).padEnd(8)} ${shortTypeLabel(a.type)}`);

  await ctx.reply(
    [
      `📋 <b>${escapeHtml(tqTestName!)}</b>${tqSection ? ` · ${escapeHtml(tqSection)}` : ''}`,
      `${plural(answers.length, 'new question')}, ${range(start, start + answers.length - 1)}:`,
      '',
      `<pre>${rows.join('\n')}</pre>`,
      'Check the answers and types, then Save.',
    ].join('\n'),
    { parse_mode: 'HTML', reply_markup: confirmKeyboard(answers.length).reply_markup },
  );
}

// ── Saving ────────────────────────────────────────────────────────────────────

async function runPool<T, R>(items: T[], limit: number, work: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (!failed && next < items.length) {
      const i = next++;
      try {
        results[i] = await work(items[i], i);
      } catch (err) {
        failed = true;
        throw err;
      }
    }
  };
  const settled = await Promise.allSettled(Array.from({ length: Math.min(limit, items.length) }, worker));
  const rejected = settled.find((s): s is PromiseRejectedResult => s.status === 'rejected');
  if (rejected) throw rejected.reason;
  return results;
}

class PhotoUploadError extends Error {
  constructor(readonly photoIndex: number, readonly uploaded: string[], cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause));
  }
}

async function save(ctx: BotContext): Promise<void> {
  const { step, teacherId, tqTestId, tqTestName, tqSection } = ctx.session;
  if (step === 'TEST_SAVING') {
    await ctx.reply('⏳ Already saving. Please wait.');
    return;
  }
  if (!tqTestId || step !== 'TEST_COLLECTING') {
    await safeEdit(ctx, '⚠️ Nothing to save. Send /test to pick a test.');
    return;
  }
  const userId = userIdOf(ctx);
  const photos = await listPhotos(userId, tqTestId);
  const answers = ctx.session.tqAnswers ?? [];
  if (photos.length === 0 || answers.length !== photos.length) {
    await ctx.reply(
      `⚠️ ${plural(photos.length, 'photo')} and ${plural(answers.length, 'answer')} — they must match before saving.`,
    );
    return;
  }

  // Lock before any network call so a second tap or webhook retry can't save twice.
  ctx.session.step = 'TEST_SAVING';
  await setSession(userId, ctx.session);

  const rateLimit = await checkUploadRateLimit(teacherId!);
  if (!rateLimit.allowed) {
    ctx.session.step = 'TEST_COLLECTING';
    await ctx.reply(`⏱ Upload limit reached. Please wait ${rateLimit.resetInSeconds}s and press Save again.`);
    return;
  }

  await safeEdit(ctx, `⏳ <b>Uploading ${plural(photos.length, 'photo')}…</b>`, { parse_mode: 'HTML' });
  const startMs = Date.now();
  const uploadedIds: string[] = [];

  try {
    const images = await runPool(photos, UPLOAD_CONCURRENCY, async (photo, i) => {
      const once = async () => testImageService.upload(tqTestId, await telegramAdapter.download(photo.fileId));
      try {
        let image;
        try {
          image = await once();
        } catch {
          await new Promise((r) => setTimeout(r, 1000));
          image = await once(); // one retry for a network or storage blip
        }
        uploadedIds.push(image.publicId);
        return image;
      } catch (err) {
        throw new PhotoUploadError(i, uploadedIds, err);
      }
    });

    const numbers = await addPictureQuestions(
      tqTestId,
      teacherId!,
      answers.map((a, i) => ({
        ...pictureQuestionContent(a.type, a.answer, randomUUID),
        imageUrl: images[i].url,
        section: tqSection ?? null,
      })),
    );

    await clearPhotos(userId, tqTestId);
    ctx.session.tqAnswers = undefined;
    ctx.session.step = 'TEST_COLLECTING';
    logger.info('TELEGRAM_TEST_QUESTIONS_SAVED', {
      teacherId, testId: tqTestId, count: photos.length, durationMs: Date.now() - startMs,
    });
    await safeEdit(
      ctx,
      `✅ <b>${plural(photos.length, 'question')} added</b> to ${escapeHtml(tqTestName!)} — ` +
        `${range(numbers.first, numbers.last)} (${numbers.total} in total).\n\n` +
        '📸 Send more photos to add more, or pick another test.',
      { parse_mode: 'HTML', reply_markup: testKeyboard().reply_markup },
    );
  } catch (err) {
    await testImageService.removeAll(uploadedIds);
    ctx.session.step = 'TEST_COLLECTING';
    logger.error('TELEGRAM_TEST_QUESTIONS_FAILED', {
      teacherId, testId: tqTestId, count: photos.length,
      error: err instanceof Error ? err.message : String(err),
    });

    if (err instanceof UnprocessableError) {
      // A student started the test meanwhile (or it is otherwise closed).
      await safeEdit(ctx, `🔒 <b>Not saved.</b> ${escapeHtml(err.message)}`, {
        parse_mode: 'HTML', reply_markup: testKeyboard().reply_markup,
      });
      return;
    }
    const which = err instanceof PhotoUploadError ? `Photo ${err.photoIndex + 1} could not be uploaded. ` : '';
    await safeEdit(
      ctx,
      `❌ <b>Nothing was saved.</b> ${which}Your photos and answers are kept — press Save to try again.`,
      { parse_mode: 'HTML', reply_markup: confirmKeyboard(photos.length).reply_markup },
    );
  }
}

// ── Cancel / callbacks ────────────────────────────────────────────────────────

/** /cancel in /test mode: throw away the photos and answers collected so far. */
export async function cancelTestStep(ctx: BotContext): Promise<void> {
  const { step, tqTestId } = ctx.session;
  if (step === 'TEST_SAVING') {
    await ctx.reply('⏳ Still saving — it cannot be cancelled now.');
    return;
  }
  if (!tqTestId || step !== 'TEST_COLLECTING') {
    ctx.session = clearTestMode(ctx.session);
    await ctx.reply('🚫 Cancelled. Send /test to add questions to a test, or /start for the question bank.');
    return;
  }
  await clearPhotos(userIdOf(ctx), tqTestId);
  ctx.session.tqAnswers = undefined;
  await ctx.reply('🚫 Photos and answers cleared. Send new photos to start again.', {
    reply_markup: testKeyboard().reply_markup,
  });
}

export async function handleTestCallback(ctx: BotContext, data: string): Promise<void> {
  if (!inTestMode(ctx.session)) {
    await safeEdit(ctx, '⚠️ This menu has expired. Send /test to start again.');
    return;
  }
  if (ctx.session.step === 'TEST_SAVING' && data !== 'tq_save') {
    await ctx.reply('⏳ Still saving the questions. Please wait.');
    return;
  }
  const arg = data.slice(data.indexOf(':') + 1);

  if (data.startsWith('tq_sch:')) return selectSchool(ctx, arg);
  if (data.startsWith('tq_bat:')) return selectBatch(ctx, arg);
  if (data.startsWith('tq_tst:')) return selectTest(ctx, arg);
  if (data.startsWith('tq_sec:')) return selectSection(ctx, parseInt(arg, 10));
  if (data.startsWith('tq_pgs:')) return showSchools(ctx, 'edit', parseInt(arg, 10) || 0);
  if (data.startsWith('tq_pgb:')) return showBatches(ctx, 'edit', parseInt(arg, 10) || 0);
  if (data.startsWith('tq_pgt:')) return showTests(ctx, 'edit', parseInt(arg, 10) || 0);

  if (data === 'tq_save') return save(ctx);
  if (data === 'tq_redo' || data === 'tq_reset') {
    if (!ctx.session.tqTestId || ctx.session.step !== 'TEST_COLLECTING') return;
    ctx.session.tqAnswers = undefined;
    if (data === 'tq_reset') {
      await clearPhotos(userIdOf(ctx), ctx.session.tqTestId);
      await safeEdit(ctx, '🗑 Photos and answers cleared. Send the photos again.', {
        reply_markup: testKeyboard().reply_markup,
      });
      return;
    }
    const photos = await listPhotos(userIdOf(ctx), ctx.session.tqTestId);
    await safeEdit(ctx, `✏️ Answers cleared. Type all ${photos.length} answers again, one per line.`);
    return;
  }

  // Navigating away drops what was collected for the current test.
  if (data === 'tq_tests' || data === 'tq_batches' || data === 'tq_schools') {
    if (ctx.session.tqTestId) await clearPhotos(userIdOf(ctx), ctx.session.tqTestId);
    ctx.session = leaveTest(ctx.session);
    if (data === 'tq_tests') return showTests(ctx, 'edit');
    ctx.session.tqBatchId = undefined;
    ctx.session.tqBatchName = undefined;
    if (data === 'tq_batches') return showBatches(ctx, 'edit');
    return showSchools(ctx, 'edit');
  }
  if (data === 'tq_exit') {
    if (ctx.session.tqTestId) await clearPhotos(userIdOf(ctx), ctx.session.tqTestId);
    ctx.session = clearTestMode(ctx.session);
    await safeEdit(ctx, '↩ Back to question bank uploads. Send /start to pick a topic, or /test to come back.');
    return;
  }
  logger.warn('TELEGRAM_UNKNOWN_CALLBACK', { data, teacherId: ctx.session.teacherId });
}
