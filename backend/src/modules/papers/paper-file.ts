// The import file for an uploaded paper, and its conversion into rows.
//
// A paper arrives as a question PDF plus an answer key; it is transcribed into
// this JSON shape and loaded with scripts/import-paper.ts. Everything here is
// pure so the checks that guard against transcription mistakes are testable.
//
// {
//   "name": "NEET Mock 04",               // shown to teachers; unique per teacher
//   "sections": [                         // in question order
//     { "name": "Physics", "count": 45 },  // Q1–45
//     { "name": "Chemistry", "count": 45 },// Q46–90
//     { "name": "Biology" }                // the rest (last count optional)
//   ],
//   "questions": [
//     { "number": 1, "type": "SINGLE_CHOICE", "text": "Which …?",
//       "options": ["CH₄", "C₂H₆", { "latex": "\\ce{C3H8}" }, "C₄H₁₀"], "answer": "B" },
//     { "number": 2, "type": "MULTI_CHOICE", "text": "…", "options": [ … ], "answer": "AC" },
//     { "number": 3, "type": "INTEGER", "text": "…", "answer": 4 },
//     { "number": 4, "image": true }
//   ]
// }
//
// "image": true marks a picture question — a diagram, chemical structure or
// table. Nothing of it is transcribed, not even its answer: it is saved as an
// empty slot holding only its number, and the teacher fills it entirely from
// Telegram (/paper) with the photo, question type and answer.
//
// A paper has no subject: its "sections" split the questions, in number
// order. A single-subject paper is one section: "sections": ["Chemistry"].
//
// Answers: a letter or letters ("B", "AC", "a, c"), 1-based option numbers
// (2, [1, 3], "13"), or an integer for INTEGER questions.

import { z } from 'zod';
import type { CorrectAnswerSnapshot, TestOptionSnapshot } from '@scientia/types';

const MAX_OPTIONS = 6;
const LETTERS = 'ABCDEF';

const optionSchema = z.union([
  z.string().trim().min(1, 'Option text cannot be empty'),
  z
    .object({
      text: z.string().trim().min(1).optional(),
      latex: z.string().trim().min(1).optional(),
    })
    .strict()
    .refine((o) => o.text || o.latex, 'Option needs text or latex'),
]);

const answerSchema = z.union([
  z.string().trim().min(1),
  z.number().int(),
  z.array(z.union([z.string().trim().min(1), z.number().int()])).min(1),
]);

const questionSchema = z
  .object({
    number: z.number().int().min(1),
    type: z.enum(['SINGLE_CHOICE', 'MULTI_CHOICE', 'INTEGER']).optional(),
    image: z.boolean().optional(),
    text: z.string().trim().min(1).optional(),
    latex: z.string().trim().min(1).optional(),
    options: z.array(optionSchema).min(2).max(MAX_OPTIONS).optional(),
    answer: answerSchema.optional(),
  })
  .strict();

const sectionSchema = z.union([
  z.string().trim().min(1).max(40),
  z
    .object({
      name: z.string().trim().min(1).max(40),
      count: z.number().int().min(1).optional(),
    })
    .strict(),
]);

const MAX_SECTIONS = 6;

export const paperFileSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    sections: z.array(sectionSchema).min(1).max(MAX_SECTIONS),
    questions: z.array(questionSchema).min(1).max(200),
  })
  .strict();

export type PaperFile = z.infer<typeof paperFileSchema>;

export type ParsedQuestion = { section: string } & (
  | {
      number: number;
      imageRequired: false;
      questionType: 'SINGLE_CHOICE' | 'MULTI_CHOICE' | 'INTEGER';
      questionText: string | null;
      latexContent: string | null;
      options: { optionText: string | null; latexContent: string | null }[];
      // 0-based indices of the correct options, or the integer answer.
      answer: number[] | number;
    }
  | {
      // A picture question: an empty slot, filled from Telegram.
      number: number;
      imageRequired: true;
    }
);

export interface PaperSection {
  name: string;
  /** First and last question number in this section. */
  from: number;
  to: number;
  count: number;
}

export interface ParsedPaper {
  name: string;
  sections: PaperSection[];
  questions: ParsedQuestion[];
}

export class PaperFileError extends Error {
  constructor(readonly problems: string[]) {
    super(`Paper file has ${problems.length} problem${problems.length === 1 ? '' : 's'}:\n- ${problems.join('\n- ')}`);
    this.name = 'PaperFileError';
  }
}

// "B" → [1]; "AC" / "a, c" / "13" / [1, 3] / ["A", "C"] → [0, 2]. Throws on
// anything that is not a clear option reference.
export function parseChoiceAnswer(raw: string | number | (string | number)[]): number[] {
  const parts: (string | number)[] = Array.isArray(raw)
    ? raw
    : typeof raw === 'number'
      ? [raw]
      : raw.toUpperCase().replace(/[\s,;/&+()]|AND/g, '').split('');

  const indices = parts.map((p) => {
    const token = typeof p === 'number' ? String(p) : p.trim().toUpperCase();
    if (/^[A-F]$/.test(token)) return LETTERS.indexOf(token);
    if (/^[1-6]$/.test(token)) return Number(token) - 1;
    throw new Error(`"${String(p)}" is not an option letter (A–F) or number (1–6)`);
  });
  return [...new Set(indices)].sort((a, b) => a - b);
}

export function parsePaperFile(json: unknown): ParsedPaper {
  if (json && typeof json === 'object' && 'subject' in json) {
    throw new PaperFileError([
      'Papers no longer take "subject". List the sections in order instead, e.g. ' +
        '"sections": [{ "name": "Physics", "count": 45 }, { "name": "Chemistry" }] ' +
        'or "sections": ["Chemistry"] for a single-subject paper.',
    ]);
  }
  const result = paperFileSchema.safeParse(json);
  if (!result.success) {
    throw new PaperFileError(
      result.error.errors.map((e) => {
        const where = describePath(json, e.path);
        return `${where}: ${e.message}`;
      }),
    );
  }

  const file = result.data;
  const problems: string[] = [];
  const seen = new Set<number>();
  const questions: ParsedQuestion[] = [];

  for (const q of file.questions) {
    const at = `Q${q.number}`;
    if (seen.has(q.number)) problems.push(`${at}: question number appears more than once`);
    seen.add(q.number);

    if (q.image === true) {
      // Nothing of a picture question is transcribed — not even its answer.
      if (q.type || q.text || q.latex || q.options || q.answer !== undefined) {
        problems.push(`${at}: a picture question takes only "number" and "image" — its type and answer are set in Telegram`);
        continue;
      }
      questions.push({ number: q.number, imageRequired: true, section: '' });
      continue;
    }

    if (!q.type) {
      problems.push(`${at}: needs "type" (or "image": true if it is a picture)`);
      continue;
    }
    if (q.answer === undefined) {
      problems.push(`${at}: needs "answer"`);
      continue;
    }
    if (!q.text && !q.latex) {
      problems.push(`${at}: needs "text" or "latex" (or "image": true if it is a picture)`);
    }

    if (q.type === 'INTEGER') {
      if (q.options) problems.push(`${at}: INTEGER questions have no options`);
      if (typeof q.answer !== 'number') {
        problems.push(`${at}: INTEGER answer must be a whole number, got ${JSON.stringify(q.answer)}`);
        continue;
      }
      questions.push({
        number: q.number,
        questionType: 'INTEGER',
        questionText: q.text ?? null,
        latexContent: q.latex ?? null,
        imageRequired: false,
        options: [],
        answer: q.answer,
        section: '',
      });
      continue;
    }

    const options = (q.options ?? []).map((o) =>
      typeof o === 'string'
        ? { optionText: o, latexContent: null }
        : { optionText: o.text ?? null, latexContent: o.latex ?? null },
    );
    if (options.length === 0) {
      problems.push(`${at}: ${q.type} needs "options"`);
      continue;
    }

    let correct: number[];
    try {
      correct = parseChoiceAnswer(q.answer);
    } catch (err) {
      problems.push(`${at}: ${(err as Error).message}`);
      continue;
    }
    const outOfRange = correct.filter((i) => i >= options.length);
    if (outOfRange.length > 0) {
      problems.push(
        `${at}: answer ${outOfRange.map((i) => LETTERS[i]).join(', ')} but the question has only ${options.length} options`,
      );
      continue;
    }
    if (q.type === 'SINGLE_CHOICE' && correct.length !== 1) {
      problems.push(`${at}: SINGLE_CHOICE needs exactly one correct option, got ${correct.length} — use MULTI_CHOICE?`);
      continue;
    }

    questions.push({
      number: q.number,
      questionType: q.type,
      questionText: q.text ?? null,
      latexContent: q.latex ?? null,
      imageRequired: false,
      options,
      answer: correct,
      section: '',
    });
  }

  const declared = file.sections.map((sec) => (typeof sec === 'string' ? { name: sec } : sec));
  const sectionProblems = checkSections(declared, file.questions.length);
  problems.push(...sectionProblems);

  if (problems.length > 0) throw new PaperFileError(problems);

  questions.sort((a, b) => a.number - b.number);
  const sections: PaperSection[] = [];
  let start = 0;
  declared.forEach((sec, i) => {
    const count = i === declared.length - 1 ? questions.length - start : sec.count!;
    const slice = questions.slice(start, start + count);
    for (const q of slice) q.section = sec.name;
    sections.push({ name: sec.name, from: slice[0].number, to: slice[slice.length - 1].number, count });
    start += count;
  });
  return { name: file.name, sections, questions };
}

// Sections split the questions in number order: every section but the last
// needs a count, and the last takes whatever is left (or must match exactly).
function checkSections(sections: { name: string; count?: number }[], total: number): string[] {
  const problems: string[] = [];
  const names = new Set<string>();
  for (const sec of sections) {
    const key = sec.name.toLowerCase();
    if (names.has(key)) problems.push(`sections: "${sec.name}" is listed more than once`);
    names.add(key);
  }
  const head = sections.slice(0, -1);
  const missing = head.filter((sec) => sec.count === undefined);
  if (missing.length > 0) {
    problems.push(
      `sections: ${missing.map((sec) => `"${sec.name}"`).join(', ')} need${missing.length === 1 ? 's' : ''} a "count" — only the last section may leave it out`,
    );
    return problems;
  }
  const headTotal = head.reduce((sum, sec) => sum + sec.count!, 0);
  const last = sections[sections.length - 1];
  if (last.count !== undefined) {
    if (headTotal + last.count !== total) {
      problems.push(`sections: counts add up to ${headTotal + last.count} but the paper has ${total} questions`);
    }
  } else if (headTotal >= total) {
    problems.push(
      `sections: the counts before "${last.name}" already cover ${headTotal} of ${total} questions, leaving none for "${last.name}"`,
    );
  }
  return problems;
}

function describePath(json: unknown, path: (string | number)[]): string {
  if (path[0] === 'questions' && typeof path[1] === 'number') {
    const n = (json as { questions?: { number?: unknown }[] })?.questions?.[path[1]]?.number;
    const label = typeof n === 'number' ? `Q${n}` : `questions[${path[1]}]`;
    return path.length > 2 ? `${label}.${path.slice(2).join('.')}` : label;
  }
  return path.join('.') || 'file';
}

// ── Rows ──────────────────────────────────────────────────────────────────────

type ChoiceOrInteger = 'SINGLE_CHOICE' | 'MULTI_CHOICE' | 'INTEGER';

export interface PaperQuestionRow {
  number: number;
  section: string;
  imageRequired: boolean;
  // null only on an unfilled picture-question slot
  questionType: ChoiceOrInteger | null;
  questionText: string | null;
  latexContent: string | null;
  optionsJson: TestOptionSnapshot[] | null;
  correctAnswerJson: CorrectAnswerSnapshot | null;
}

export interface QuestionContent {
  questionType: ChoiceOrInteger;
  optionsJson: TestOptionSnapshot[];
  correctAnswerJson: CorrectAnswerSnapshot;
}

// Option ids must be UUIDs: students' answers reference them, and the answer
// validator only accepts UUIDs. Positions are 1-based (A = 1).
function choiceContent(
  questionType: 'SINGLE_CHOICE' | 'MULTI_CHOICE',
  options: { optionText: string | null; latexContent: string | null }[],
  correct: number[],
  makeId: () => string,
): QuestionContent {
  const optionsJson: TestOptionSnapshot[] = options.map((o, i) => ({
    id: makeId(),
    position: i + 1,
    optionText: o.optionText,
    optionImageUrl: null,
    latexContent: o.latexContent,
    isCorrect: correct.includes(i),
  }));
  return {
    questionType,
    optionsJson,
    correctAnswerJson: { type: 'choice', optionIds: optionsJson.filter((o) => o.isCorrect).map((o) => o.id) },
  };
}

export function toPaperQuestionRows(questions: ParsedQuestion[], makeId: () => string): PaperQuestionRow[] {
  return questions.map((q) => {
    if (q.imageRequired) {
      return {
        number: q.number,
        section: q.section,
        imageRequired: true,
        questionType: null,
        questionText: null,
        latexContent: null,
        optionsJson: null,
        correctAnswerJson: null,
      };
    }
    const content: QuestionContent =
      q.questionType === 'INTEGER'
        ? { questionType: 'INTEGER', optionsJson: [], correctAnswerJson: { type: 'integer', value: q.answer as number } }
        : choiceContent(q.questionType, q.options, q.answer as number[], makeId);
    return {
      number: q.number,
      section: q.section,
      imageRequired: false,
      questionText: q.questionText,
      latexContent: q.latexContent,
      ...content,
    };
  });
}

// What a picture question becomes once its type and answer are set in
// Telegram. The photo carries the whole question, so the options are just the
// labels A–D — as for picture questions uploaded to the question bank.
// `answer` is already normalised: "B", "ACD", "42", "True" / "False".
export function pictureQuestionContent(
  type: 'SINGLE' | 'MULTI' | 'INTEGER' | 'TRUE_FALSE',
  answer: string,
  makeId: () => string,
): QuestionContent {
  if (type === 'INTEGER') {
    return { questionType: 'INTEGER', optionsJson: [], correctAnswerJson: { type: 'integer', value: parseInt(answer, 10) } };
  }
  if (type === 'TRUE_FALSE') {
    const isTrue = answer.toUpperCase() === 'TRUE';
    return choiceContent(
      'SINGLE_CHOICE',
      [{ optionText: 'True', latexContent: null }, { optionText: 'False', latexContent: null }],
      [isTrue ? 0 : 1],
      makeId,
    );
  }
  return choiceContent(
    type === 'SINGLE' ? 'SINGLE_CHOICE' : 'MULTI_CHOICE',
    ['A', 'B', 'C', 'D'].map((l) => ({ optionText: `Option ${l}`, latexContent: null })),
    parseChoiceAnswer(answer),
    makeId,
  );
}

// "A, C" style label of a stored answer, for summaries.
export function answerLabel(row: Pick<PaperQuestionRow, 'optionsJson' | 'correctAnswerJson'>): string {
  if (!row.correctAnswerJson || !row.optionsJson) return '—';
  if (row.correctAnswerJson.type === 'integer') return String(row.correctAnswerJson.value);
  const ids = new Set(row.correctAnswerJson.optionIds);
  return row.optionsJson
    .filter((o) => ids.has(o.id))
    .map((o) => o.optionText === 'True' || o.optionText === 'False' ? o.optionText : LETTERS[o.position - 1])
    .join(', ');
}
