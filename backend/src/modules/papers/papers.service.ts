import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { NotFoundError, ForbiddenError, ConflictError, UnprocessableError } from '../../shared/errors';
import { invalidate, CACHE_KEYS } from '../../shared/cache';
import { getTest } from '../tests/tests.service';
import { toPaperQuestionRows, answerLabel, type ParsedPaper, type QuestionContent } from './paper-file';
import type { CreateTestFromPaperInput } from '@scientia/validators';
import type { TestWithQuestionsDto, TestOptionSnapshot, CorrectAnswerSnapshot } from '@scientia/types';

export interface PaperSummaryDto {
  id: string;
  name: string;
  /** Null for papers uploaded with sections. */
  subjectId: string | null;
  subjectName: string | null;
  /** Section names in question order; empty for older single-subject papers. */
  sections: string[];
  questionCount: number;
  pictureQuestions: number;
  // Picture questions not yet filled in from Telegram.
  pendingImages: number[];
  createdAt: string;
}

// A picture-question slot is filled once Telegram has given it a photo, a
// type and an answer — all three are saved together.
type SlotFields = { imageRequired: boolean; questionImageUrl: string | null; questionType: string | null };
const isUnfilled = (q: SlotFields) => q.imageRequired && (!q.questionImageUrl || !q.questionType);

const pendingNumbers = (questions: (SlotFields & { number: number })[]) =>
  questions.filter(isUnfilled).map((q) => q.number);

/** Distinct section names in question order. */
export function sectionNames(questions: { section: string | null }[]): string[] {
  const names: string[] = [];
  for (const q of questions) if (q.section && !names.includes(q.section)) names.push(q.section);
  return names;
}

export async function listPapers(teacherId: string): Promise<PaperSummaryDto[]> {
  const papers = await prisma.paper.findMany({
    where: { teacherId },
    include: {
      subject: { select: { name: true } },
      questions: {
        select: { number: true, imageRequired: true, questionImageUrl: true, questionType: true, section: true },
        orderBy: { number: 'asc' },
      },
    },
    orderBy: { createdAt: 'desc' },
  });
  return papers.map((p) => ({
    id: p.id,
    name: p.name,
    subjectId: p.subjectId,
    subjectName: p.subject?.name ?? null,
    sections: sectionNames(p.questions),
    questionCount: p.questions.length,
    pictureQuestions: p.questions.filter((q) => q.imageRequired).length,
    pendingImages: pendingNumbers(p.questions),
    createdAt: p.createdAt.toISOString(),
  }));
}

// Creates an ordinary DRAFT test holding a copy of the paper's questions — the
// same thing test generation produces, so scheduling, exams, scoring and
// analytics need nothing new. Later changes to the paper (e.g. a re-sent
// picture question) do not reach tests already created from it.
export async function createTestFromPaper(
  teacherId: string,
  paperId: string,
  data: CreateTestFromPaperInput,
): Promise<TestWithQuestionsDto> {
  const [paper, batch] = await Promise.all([
    prisma.paper.findUnique({
      where: { id: paperId },
      include: { questions: { orderBy: { number: 'asc' } } },
    }),
    data.batchId
      ? prisma.batch.findUnique({ where: { id: data.batchId }, select: { teacherId: true } })
      : Promise.resolve(null),
  ]);
  if (!paper) throw new NotFoundError('Uploaded test not found');
  if (paper.teacherId !== teacherId) throw new ForbiddenError('This uploaded test is not yours');

  const pending = pendingNumbers(paper.questions);
  if (pending.length > 0) {
    throw new UnprocessableError(
      `${pending.map((n) => `Q${n}`).join(', ')} still need${pending.length === 1 ? 's' : ''} to be added from Telegram with /paper first.`,
    );
  }

  if (data.batchId) {
    if (!batch) throw new NotFoundError('Batch not found');
    if (batch.teacherId !== teacherId) throw new ForbiddenError('You do not own this batch');
  }

  const test = await prisma.$transaction(async (tx) => {
    const created = await tx.test.create({
      data: {
        name: data.name,
        teacherId,
        subjectId: paper.subjectId,
        batchId: data.batchId ?? null,
        durationMinutes: data.durationMinutes,
        scheduledAt: new Date(data.scheduledAt),
        status: 'DRAFT',
      },
    });
    await tx.testQuestion.createMany({
      // Every question is complete here — unfilled slots were refused above.
      data: paper.questions.map((q, index) => ({
        testId: created.id,
        originalQuestionId: null,
        questionText: q.questionText,
        questionImageUrl: q.questionImageUrl,
        latexContent: q.latexContent,
        questionType: q.questionType!,
        optionsJson: q.optionsJson as Prisma.InputJsonValue,
        correctAnswerJson: q.correctAnswerJson as Prisma.InputJsonValue,
        position: index + 1,
        section: q.section,
      })),
    });
    return created;
  });

  await invalidate(CACHE_KEYS.teacherTests(teacherId));
  return getTest(test.id, teacherId);
}

// ── Import (scripts/import-paper.ts) ──────────────────────────────────────────

export interface ImportResult {
  paperId: string;
  replaced: boolean;
  // Picture questions already filled from Telegram that were kept across a re-import.
  keptPictures: number[];
  pendingPictures: number[];
}

export async function importPaper(params: {
  teacherId: string;
  paper: ParsedPaper;
  replace: boolean;
}): Promise<ImportResult> {
  // Uploaded papers have no subject: their questions carry section names.
  const { teacherId, paper, replace } = params;
  const rows = toPaperQuestionRows(paper.questions, randomUUID);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.paper.findUnique({
      where: { teacherId_name: { teacherId, name: paper.name } },
      include: { questions: true },
    });
    if (existing && !replace) {
      throw new ConflictError(`An uploaded test named "${paper.name}" already exists — pass --replace to overwrite it.`);
    }

    // Re-importing a corrected file must not throw away picture questions
    // already filled from Telegram: keep each one for the same number.
    const filled = new Map(
      (existing?.questions ?? []).filter((q) => q.imageRequired && !isUnfilled(q)).map((q) => [q.number, q]),
    );

    let paperId: string;
    if (existing) {
      await tx.paperQuestion.deleteMany({ where: { paperId: existing.id } });
      await tx.paper.update({ where: { id: existing.id }, data: { subjectId: null } });
      paperId = existing.id;
    } else {
      paperId = (await tx.paper.create({ data: { teacherId, subjectId: null, name: paper.name } })).id;
    }

    const keptPictures: number[] = [];
    await tx.paperQuestion.createMany({
      data: rows.map((r) => {
        const old = r.imageRequired ? filled.get(r.number) : undefined;
        if (old) {
          keptPictures.push(r.number);
          return {
            paperId,
            number: r.number,
            section: r.section,
            imageRequired: true,
            questionType: old.questionType,
            questionImageUrl: old.questionImageUrl,
            optionsJson: old.optionsJson as Prisma.InputJsonValue,
            correctAnswerJson: old.correctAnswerJson as Prisma.InputJsonValue,
          };
        }
        return {
          paperId,
          number: r.number,
          section: r.section,
          imageRequired: r.imageRequired,
          questionType: r.questionType,
          questionText: r.questionText,
          latexContent: r.latexContent,
          // An unfilled slot stores no options or answer at all (SQL NULL).
          optionsJson: (r.optionsJson ?? undefined) as Prisma.InputJsonValue | undefined,
          correctAnswerJson: (r.correctAnswerJson ?? undefined) as Prisma.InputJsonValue | undefined,
        };
      }),
    });

    return {
      paperId,
      replaced: !!existing,
      keptPictures,
      pendingPictures: rows.filter((r) => r.imageRequired && !keptPictures.includes(r.number)).map((r) => r.number),
    };
  });
}

// ── Telegram (/paper) ─────────────────────────────────────────────────────────

export interface PictureSlot {
  id: string;
  number: number;
  filled: boolean;
  // e.g. "single correct · B" once filled
  summary: string | null;
}

const TYPE_SHORT: Record<string, string> = {
  SINGLE_CHOICE: 'single correct',
  MULTI_CHOICE: 'multiple correct',
  INTEGER: 'integer',
};

export async function getPictureSlots(
  paperId: string,
  teacherId: string,
): Promise<{ name: string; slots: PictureSlot[] } | null> {
  const paper = await prisma.paper.findFirst({
    where: { id: paperId, teacherId },
    include: { questions: { where: { imageRequired: true }, orderBy: { number: 'asc' } } },
  });
  if (!paper) return null;
  return {
    name: paper.name,
    slots: paper.questions.map((q) => {
      const filled = !isUnfilled(q);
      return {
        id: q.id,
        number: q.number,
        filled,
        summary: filled
          ? `${TYPE_SHORT[q.questionType!]} · ${answerLabel({
              optionsJson: q.optionsJson as unknown as TestOptionSnapshot[],
              correctAnswerJson: q.correctAnswerJson as unknown as CorrectAnswerSnapshot,
            })}`
          : null,
      };
    }),
  };
}

// Fills (or re-fills) a picture-question slot. A previous photo is not deleted
// from Cloudinary: tests already created from this paper still show it.
export async function fillPictureQuestion(
  paperQuestionId: string,
  teacherId: string,
  content: QuestionContent & { imageUrl: string },
): Promise<void> {
  const { count } = await prisma.paperQuestion.updateMany({
    where: { id: paperQuestionId, imageRequired: true, paper: { teacherId } },
    data: {
      questionImageUrl: content.imageUrl,
      questionType: content.questionType,
      optionsJson: content.optionsJson as unknown as Prisma.InputJsonValue,
      correctAnswerJson: content.correctAnswerJson as unknown as Prisma.InputJsonValue,
    },
  });
  if (count === 0) throw new NotFoundError('Question not found in your uploaded tests');
}
