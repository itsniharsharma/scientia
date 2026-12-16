// The answer sheet a teacher types in /test mode: one answer per line, in the
// same order as the photos. The type of each question is read from its answer,
// so nobody picks it by hand:
//
//   A        → single correct
//   C D      → multiple correct (letters with a gap; "C,D" and "CD" work too)
//   23 / -5  → integer
//   True     → true / false
//
// Options are letters only. Digits always mean an integer answer, so "2" can
// never be mistaken for option B.
import type { UploadQuestionType } from '../types';

export interface SheetAnswer {
  type: UploadQuestionType;
  /** Normalised as the rest of the bot expects: "B", "ACD", "42", "True". */
  answer: string;
}

export type SheetResult =
  | { ok: true; answers: SheetAnswer[] }
  | { ok: false; problems: string[] };

const INT_MAX = 2_147_483_647; // integer answers are stored as 32-bit ints

export function parseAnswerLine(raw: string): SheetAnswer | string {
  const line = raw.trim().toUpperCase();

  if (/^[-−]?\d+$/.test(line)) {
    const value = parseInt(line.replace('−', '-'), 10);
    if (Math.abs(value) > INT_MAX) return 'that number is too large';
    return { type: 'INTEGER', answer: String(value) };
  }
  if (/^\d*[.,]\d+$/.test(line)) return 'integer answers must be whole numbers';
  if (line === 'TRUE' || line === 'FALSE') {
    return { type: 'TRUE_FALSE', answer: line === 'TRUE' ? 'True' : 'False' };
  }

  // Letters, split on spaces or commas; "CD" is read as C and D.
  const letters = line.replace(/[\s,]+/g, '').split('');
  if (letters.length === 0) return 'empty';
  if (!letters.every((l) => /^[A-D]$/.test(l))) {
    return 'use option letters A–D (e.g. B or A C), or a whole number';
  }
  if (new Set(letters).size !== letters.length) return 'an option is repeated';
  if (letters.length === 1) return { type: 'SINGLE', answer: letters[0] };
  return { type: 'MULTI', answer: [...letters].sort().join('') };
}

/** Parses a whole message. Blank lines are skipped; any bad line rejects it all. */
export function parseAnswerSheet(text: string): SheetResult {
  const answers: SheetAnswer[] = [];
  const problems: string[] = [];
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');

  lines.forEach((line, i) => {
    const parsed = parseAnswerLine(line);
    if (typeof parsed === 'string') problems.push(`Answer ${i + 1} "${line.trim()}": ${parsed}`);
    else answers.push(parsed);
  });

  return problems.length ? { ok: false, problems } : { ok: true, answers };
}

/** "C D" for multi, as the teacher typed it; the rest unchanged. */
export function showAnswer(a: SheetAnswer): string {
  return a.type === 'MULTI' ? a.answer.split('').join(' ') : a.answer;
}

export function shortTypeLabel(type: UploadQuestionType): string {
  return { SINGLE: 'single', MULTI: 'multi', INTEGER: 'integer', TRUE_FALSE: 'true/false' }[type];
}
