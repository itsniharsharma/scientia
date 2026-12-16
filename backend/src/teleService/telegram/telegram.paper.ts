/**
 * /paper — adding the picture questions of an uploaded paper.
 *
 * Papers are imported from a PDF + answer key with their picture questions
 * (diagrams, chemical structures, tables) left out entirely: each is an empty
 * slot holding only its number (scripts/import-paper.ts). Here the teacher
 * fills a slot the same way a question-bank photo is uploaded:
 *
 *   pick the paper → tap Q7 → send the photo → choose the type → type the answer → Save
 *
 * While session.paperId is set the bot is in "paper mode": photos go to the
 * paper, never to the question bank. /start leaves paper mode.
 */
import { randomUUID } from 'crypto';
import { Markup } from 'telegraf';
import type { BotContext, TelegramSession } from './telegram.types';
import type { UploadQuestionType } from '../types';
import { setSession, clearTestMode } from './telegram.session';
import { telegramAdapter } from './telegram.adapter';
import { checkUploadRateLimit } from './telegram.rate-limit';
import { typeLabel, getAnswerFormatHint, normalizeAnswer } from './telegram.answers';
import { validateAnswerOrNull } from '../services/validation.service';
import { logger } from '../../shared/logger';
import { listPapers, getPictureSlots, type PictureSlot } from '../../modules/papers/papers.service';
import { pictureQuestionContent } from '../../modules/papers/paper-file';
import { paperImageService } from '../services/paper-image.service';
import { UploadCloudinaryError, UploadImageError } from '../errors';

const PAGE_SIZE = 8;
const TYPES: UploadQuestionType[] = ['SINGLE', 'MULTI', 'INTEGER', 'TRUE_FALSE'];

type Button = ReturnType<typeof Markup.button.callback>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function safeEdit(ctx: BotContext, text: string, extra?: any): Promise<void> {
  try {
    await ctx.editMessageText(text, extra);
  } catch {
    await ctx.reply(text, extra);
  }
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ── Session helpers ───────────────────────────────────────────────────────────

export const inPaperMode = (session: TelegramSession) => !!session.paperId;

const PAPER_STEPS = new Set([
  'PAPER_AWAITING_PHOTO',
  'PAPER_AWAITING_TYPE',
  'PAPER_AWAITING_ANSWER',
  'PAPER_CONFIRMING',
  'PAPER_UPLOADING',
]);
export const isPaperStep = (session: TelegramSession) => !!session.step && PAPER_STEPS.has(session.step);

/** Drops the chosen question and everything given for it; stays on the same paper. */
function clearPaperQuestion(session: TelegramSession): TelegramSession {
  const {
    paperQuestionId: _q,
    paperQuestionNumber: _n,
    fileId: _f,
    fileUniqueId: _u,
    questionType: _t,
    correctAnswer: _a,
    ...rest
  } = session;
  return { ...rest, step: isPaperStep(session) ? undefined : session.step };
}

/** Leaves paper mode entirely. */
export function clearPaperMode(session: TelegramSession): TelegramSession {
  const { paperId: _p, paperName: _pn, ...rest } = clearPaperQuestion(session);
  return rest;
}

// ── Keyboards ─────────────────────────────────────────────────────────────────

function papersKeyboard(papers: { id: string; name: string; pending: number }[], page: number) {
  const totalPages = Math.max(1, Math.ceil(papers.length / PAGE_SIZE));
  const p = Math.max(0, Math.min(page, totalPages - 1));
  const rows: Button[][] = papers
    .slice(p * PAGE_SIZE, (p + 1) * PAGE_SIZE)
    .map((paper) => [
      Markup.button.callback(
        `${paper.pending > 0 ? `⏳ ${paper.pending}` : '✅'}  ${paper.name}`.slice(0, 60),
        `ppr_sel:${paper.id}`,
      ),
    ]);
  const nav: Button[] = [];
  if (p > 0) nav.push(Markup.button.callback('◀ Prev', `ppr_pag:${p - 1}`));
  if (p < totalPages - 1) nav.push(Markup.button.callback('Next ▶', `ppr_pag:${p + 1}`));
  if (nav.length) rows.push(nav);
  rows.push([Markup.button.callback('↩ Back to question bank', 'ppr_exit')]);
  return Markup.inlineKeyboard(rows);
}

function slotsKeyboard(slots: PictureSlot[]) {
  const rows: Button[][] = [];
  for (let i = 0; i < slots.length; i += 4) {
    rows.push(
      slots
        .slice(i, i + 4)
        .map((s) => Markup.button.callback(`Q${s.number} ${s.filled ? '✅' : '⏳'}`, `ppr_q:${s.id}`)),
    );
  }
  rows.push([
    Markup.button.callback('📄 Other tests', 'ppr_list'),
    Markup.button.callback('↩ Question bank', 'ppr_exit'),
  ]);
  return Markup.inlineKeyboard(rows);
}

// Same choices as question-bank uploads, under paper-specific callbacks.
function typeKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('🔵 Single Correct', 'ppr_typ:SINGLE')],
    [Markup.button.callback('🟢 Multiple Correct', 'ppr_typ:MULTI')],
    [Markup.button.callback('🔢 Integer', 'ppr_typ:INTEGER')],
    [Markup.button.callback('✅ True / False', 'ppr_typ:TRUE_FALSE')],
    [Markup.button.callback('❌ Cancel', 'ppr_cancel')],
  ]);
}

function confirmKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('💾 Save', 'ppr_save'), Markup.button.callback('❌ Cancel', 'ppr_cancel')],
  ]);
}

// ── Screens ───────────────────────────────────────────────────────────────────

async function showPaperList(ctx: BotContext, how: 'reply' | 'edit', page = 0): Promise<void> {
  const papers = (await listPapers(ctx.session.teacherId!))
    .filter((p) => p.pictureQuestions > 0)
    // Papers still missing picture questions first.
    .sort((a, b) => Number(b.pendingImages.length > 0) - Number(a.pendingImages.length > 0));

  const send = how === 'edit' ? (t: string, e: object) => safeEdit(ctx, t, e) : (t: string, e: object) => ctx.reply(t, e);

  if (papers.length === 0) {
    await send(
      '📄 <b>Uploaded tests</b>\n\nNone of your uploaded tests has picture questions to add.',
      { parse_mode: 'HTML', reply_markup: papersKeyboard([], 0).reply_markup },
    );
    return;
  }

  await send(
    '📄 <b>Uploaded tests</b>\n\nPick a test to add its picture questions.\n⏳ = questions still missing',
    {
      parse_mode: 'HTML',
      reply_markup: papersKeyboard(
        papers.map((p) => ({ id: p.id, name: p.name, pending: p.pendingImages.length })),
        page,
      ).reply_markup,
    },
  );
}

async function showSlots(ctx: BotContext, how: 'reply' | 'edit', lead?: string): Promise<void> {
  const paper = await getPictureSlots(ctx.session.paperId!, ctx.session.teacherId!);
  if (!paper) {
    ctx.session = clearPaperMode(ctx.session);
    await ctx.reply('⚠️ That uploaded test no longer exists. Send /paper to pick another.');
    return;
  }

  const pending = paper.slots.filter((s) => !s.filled).map((s) => `Q${s.number}`);
  const text = [
    lead,
    `📄 <b>${escapeHtml(paper.name)}</b>`,
    '',
    pending.length > 0
      ? `Picture questions still missing: <b>${pending.join(', ')}</b>\n\nTap a question, then send its photo.`
      : '✅ Every picture question is added — the test is ready to schedule on the website.\n\nTap a question to redo it.',
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  const extra = { parse_mode: 'HTML' as const, reply_markup: slotsKeyboard(paper.slots).reply_markup };
  if (how === 'edit') await safeEdit(ctx, text, extra);
  else await ctx.reply(text, extra);
}

function summary(session: TelegramSession): string {
  return [
    '📋 <b>Picture question</b>',
    '',
    `📄 <b>Test:</b>    ${escapeHtml(session.paperName ?? '—')}`,
    `#️⃣ <b>Number:</b>  Q${session.paperQuestionNumber}`,
    `🔢 <b>Type:</b>    ${session.questionType ? typeLabel(session.questionType) : '—'}`,
    `✅ <b>Answer:</b>  ${session.correctAnswer ?? '—'}`,
    '',
    'Press <b>Save</b> to confirm or <b>Cancel</b> to discard.',
  ].join('\n');
}

// ── Actions ───────────────────────────────────────────────────────────────────

export async function handlePaperCommand(ctx: BotContext): Promise<void> {
  if (ctx.session.step === 'TEST_SAVING') {
    await ctx.reply('⏳ Still saving the questions. Please wait.');
    return;
  }
  // /paper leaves /test mode; anything collected there is dropped.
  if (ctx.session.testMode) ctx.session = clearTestMode(ctx.session);
  if (ctx.session.step && !isPaperStep(ctx.session)) {
    await ctx.reply('⏳ Finish or /cancel the current upload first.');
    return;
  }
  ctx.session = clearPaperQuestion(ctx.session);
  await showPaperList(ctx, 'reply');
}

async function selectPaper(ctx: BotContext, paperId: string): Promise<void> {
  const paper = await getPictureSlots(paperId, ctx.session.teacherId!);
  if (!paper) {
    await safeEdit(ctx, '⚠️ Uploaded test not found. Send /paper to refresh.');
    return;
  }
  ctx.session = { ...clearPaperQuestion(ctx.session), paperId, paperName: paper.name };
  await showSlots(ctx, 'edit');
}

async function selectQuestion(ctx: BotContext, paperQuestionId: string): Promise<void> {
  if (!ctx.session.paperId) {
    await safeEdit(ctx, '⚠️ Session expired. Send /paper to start again.');
    return;
  }
  const paper = await getPictureSlots(ctx.session.paperId, ctx.session.teacherId!);
  const slot = paper?.slots.find((s) => s.id === paperQuestionId);
  if (!paper || !slot) {
    await safeEdit(ctx, '⚠️ Question not found. Send /paper to refresh.');
    return;
  }

  ctx.session = {
    ...clearPaperQuestion(ctx.session),
    paperQuestionId: slot.id,
    paperQuestionNumber: slot.number,
    step: 'PAPER_AWAITING_PHOTO',
  };

  await safeEdit(
    ctx,
    [
      `📄 ${escapeHtml(paper.name)} · <b>Q${slot.number}</b>`,
      '',
      `📸 Send the photo of Q${slot.number}.`,
      slot.filled ? `<i>It replaces what is saved now (${escapeHtml(slot.summary ?? '')}).</i>` : undefined,
      '',
      '/cancel to pick another question.',
    ]
      .filter((line) => line !== undefined)
      .join('\n'),
    { parse_mode: 'HTML' },
  );
}

export async function handlePaperPhoto(ctx: BotContext): Promise<void> {
  if (ctx.session.step === 'PAPER_UPLOADING') {
    await ctx.reply('⏳ Still saving the previous question. Please wait.');
    return;
  }
  if (!ctx.session.paperQuestionId) {
    await showSlots(ctx, 'reply', '👆 First tap the question this photo belongs to.\n');
    return;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const photos = (ctx.message as any)?.photo as Array<{ file_id: string; file_unique_id: string }> | undefined;
  if (!photos?.length) {
    await ctx.reply('⚠️ Could not read the photo. Please try again.');
    return;
  }
  const largest = photos[photos.length - 1];

  // A new photo restarts the question: type and answer are asked again.
  ctx.session.fileId = largest.file_id;
  ctx.session.fileUniqueId = largest.file_unique_id;
  ctx.session.questionType = undefined;
  ctx.session.correctAnswer = undefined;
  ctx.session.step = 'PAPER_AWAITING_TYPE';

  await ctx.reply(`🖼 <b>Q${ctx.session.paperQuestionNumber} photo received!</b>\n\nSelect the question type:`, {
    parse_mode: 'HTML',
    reply_markup: typeKeyboard().reply_markup,
  });
}

async function selectType(ctx: BotContext, type: string): Promise<void> {
  if (ctx.session.step !== 'PAPER_AWAITING_TYPE' && ctx.session.step !== 'PAPER_AWAITING_ANSWER') {
    await safeEdit(ctx, '⚠️ Send the photo first.');
    return;
  }
  if (!TYPES.includes(type as UploadQuestionType)) {
    await safeEdit(ctx, '⚠️ Unknown question type. Please select again.', { reply_markup: typeKeyboard().reply_markup });
    return;
  }
  ctx.session.questionType = type as UploadQuestionType;
  ctx.session.step = 'PAPER_AWAITING_ANSWER';
  await safeEdit(
    ctx,
    `🔢 <b>Q${ctx.session.paperQuestionNumber} · ${typeLabel(type as UploadQuestionType)}</b>\n\n${getAnswerFormatHint(type as UploadQuestionType)}\n\n✏️ Type the answer:`,
    { parse_mode: 'HTML' },
  );
}

/** Text typed while in paper mode: the answer, or a nudge to the next step. */
export async function handlePaperText(ctx: BotContext): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const text = ((ctx.message as any)?.text as string | undefined) ?? '';
  const { step, questionType, paperQuestionNumber } = ctx.session;

  if (step === 'PAPER_AWAITING_ANSWER' && questionType) {
    const error = validateAnswerOrNull(questionType, text);
    if (error) {
      await ctx.reply(`❌ <b>Invalid answer format</b>\n\n${error}\n\n${getAnswerFormatHint(questionType)}`, {
        parse_mode: 'HTML',
      });
      return;
    }
    ctx.session.correctAnswer = normalizeAnswer(questionType, text);
    ctx.session.step = 'PAPER_CONFIRMING';
    await ctx.reply(summary(ctx.session), { parse_mode: 'HTML', reply_markup: confirmKeyboard().reply_markup });
    return;
  }

  if (step === 'PAPER_AWAITING_TYPE') {
    await ctx.reply('👆 Select the question type above, or /cancel.');
  } else if (step === 'PAPER_CONFIRMING') {
    await ctx.reply('👆 Press Save or Cancel above.');
  } else if (paperQuestionNumber) {
    await ctx.reply(`📸 Send the photo for Q${paperQuestionNumber}, or /cancel.`);
  } else {
    await showSlots(ctx, 'reply', '👆 Tap a question, then send its photo.\n');
  }
}

async function save(ctx: BotContext): Promise<void> {
  if (ctx.session.step === 'PAPER_UPLOADING') {
    await ctx.reply('⏳ Already saving. Please wait until it completes.');
    return;
  }
  const { teacherId, paperId, paperQuestionId, paperQuestionNumber, fileId, questionType, correctAnswer } = ctx.session;
  if (
    ctx.session.step !== 'PAPER_CONFIRMING' ||
    !teacherId || !paperId || !paperQuestionId || !fileId || !questionType || !correctAnswer
  ) {
    await safeEdit(ctx, '⚠️ Nothing to save. Tap a question and send its photo.');
    return;
  }

  const telegramId = ctx.from!.id.toString();
  // Lock before any network call, as confirmUpload does for bank uploads.
  ctx.session.step = 'PAPER_UPLOADING';
  await setSession(telegramId, ctx.session);

  const rateLimit = await checkUploadRateLimit(teacherId);
  if (!rateLimit.allowed) {
    ctx.session.step = 'PAPER_CONFIRMING';
    await ctx.reply(`⏱ Upload limit reached. Please wait ${rateLimit.resetInSeconds}s and press Save again.`);
    return;
  }

  await safeEdit(ctx, `🗜 <b>Saving Q${paperQuestionNumber}…</b>`, { parse_mode: 'HTML' });

  const content = pictureQuestionContent(questionType, correctAnswer, randomUUID);
  const attempt = async () =>
    paperImageService.save({
      paperId,
      paperQuestionId,
      teacherId,
      content,
      imageStream: await telegramAdapter.download(fileId),
    });

  try {
    try {
      await attempt();
    } catch (err) {
      if (!(err instanceof UploadCloudinaryError)) throw err;
      logger.warn('TELEGRAM_PAPER_CLOUDINARY_RETRY', { teacherId, paperId, paperQuestionId });
      await new Promise((r) => setTimeout(r, 1500));
      await attempt();
    }
  } catch (err) {
    logger.error('TELEGRAM_PAPER_QUESTION_FAILED', {
      teacherId,
      paperId,
      paperQuestionId,
      error: err instanceof Error ? err.message : String(err),
    });
    // Keep the type and answer; only the photo has to be sent again.
    ctx.session.step = 'PAPER_AWAITING_PHOTO';
    ctx.session.fileId = undefined;
    ctx.session.fileUniqueId = undefined;
    const reason =
      err instanceof UploadImageError
        ? 'The photo could not be processed. Please send a clearer image.'
        : err instanceof UploadCloudinaryError
          ? 'Image storage is temporarily unavailable. Nothing was saved — please send the photo again.'
          : 'The question could not be saved. Please send the photo again.';
    await safeEdit(ctx, `❌ <b>Q${paperQuestionNumber} not saved</b>\n\n${reason}`, { parse_mode: 'HTML' });
    return;
  }

  logger.info('TELEGRAM_PAPER_QUESTION_SAVED', { teacherId, paperId, paperQuestionId });
  ctx.session = clearPaperQuestion(ctx.session);
  await safeEdit(ctx, `✅ <b>Q${paperQuestionNumber} saved.</b>`, { parse_mode: 'HTML' });
  await showSlots(ctx, 'reply');
}

/** /cancel while in paper mode: drop the chosen question, back to the question list. */
export async function cancelPaperStep(ctx: BotContext): Promise<void> {
  if (ctx.session.step === 'PAPER_UPLOADING') {
    await ctx.reply('⏳ Still saving — it cannot be cancelled now.');
    return;
  }
  ctx.session = clearPaperQuestion(ctx.session);
  await showSlots(ctx, 'reply', '🚫 Cancelled.\n');
}

/** Handles ppr_* callbacks. */
export async function handlePaperCallback(ctx: BotContext, data: string): Promise<void> {
  if (data.startsWith('ppr_sel:')) return selectPaper(ctx, data.slice(8));
  if (data.startsWith('ppr_pag:')) return showPaperList(ctx, 'edit', parseInt(data.slice(8), 10) || 0);
  if (data.startsWith('ppr_q:')) return selectQuestion(ctx, data.slice(6));
  if (data.startsWith('ppr_typ:')) return selectType(ctx, data.slice(8));
  if (data === 'ppr_save') return save(ctx);
  if (data === 'ppr_cancel') return cancelPaperStep(ctx);
  if (data === 'ppr_list') {
    ctx.session = clearPaperQuestion(ctx.session);
    return showPaperList(ctx, 'edit');
  }
  if (data === 'ppr_exit') {
    ctx.session = clearPaperMode(ctx.session);
    await safeEdit(ctx, '↩ Back to question bank uploads. Send /start to pick a topic, or /paper to come back.');
    return;
  }
  logger.warn('TELEGRAM_UNKNOWN_CALLBACK', { data, teacherId: ctx.session.teacherId });
}
