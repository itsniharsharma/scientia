import type { CorrectAnswerSnapshot, SectionScoreDto, SelectedAnswer } from '@scientia/types';

export interface MarkingScheme {
  marksCorrect: number;
  /** Usually negative. */
  marksWrong: number;
  /** Multi-correct: +1 per correct option picked when no wrong option is picked. */
  multiPartial: boolean;
}

/** The scheme every test used before schemes were configurable (NEET / JEE Main). */
export const DEFAULT_SCHEME: MarkingScheme = { marksCorrect: 4, marksWrong: -1, multiPartial: false };

export function isAttempted(selected: SelectedAnswer | null): boolean {
  if (!selected) return false;
  if (selected.type === 'integer') return selected.value !== null;
  return selected.optionIds.length > 0;
}

/**
 * isCorrect: true = fully right, false = wrong or only partly right,
 * null = not attempted. A partly right answer has isCorrect false and
 * positive points.
 */
export function scoreResponse(
  questionType: 'SINGLE_CHOICE' | 'MULTI_CHOICE' | 'INTEGER',
  selected: SelectedAnswer | null,
  correct: CorrectAnswerSnapshot,
  scheme: MarkingScheme = DEFAULT_SCHEME,
): { isCorrect: boolean | null; points: number } {
  if (!isAttempted(selected)) {
    return { isCorrect: null, points: 0 };
  }
  const wrong = { isCorrect: false, points: scheme.marksWrong };
  const right = { isCorrect: true, points: scheme.marksCorrect };

  if (questionType === 'INTEGER') {
    if (selected!.type !== 'integer' || correct.type !== 'integer') return wrong;
    return selected!.value === correct.value ? right : wrong;
  }

  // SINGLE_CHOICE or MULTI_CHOICE
  if (selected!.type !== 'choice' || correct.type !== 'choice') return wrong;

  const picked = new Set(selected!.optionIds);
  const answer = new Set(correct.optionIds);
  const pickedWrong = [...picked].some((id) => !answer.has(id));
  if (!pickedWrong && picked.size === answer.size) return right;

  if (questionType === 'MULTI_CHOICE' && scheme.multiPartial && !pickedWrong) {
    // Some, not all, of the correct options and nothing wrong.
    return { isCorrect: false, points: picked.size };
  }
  return wrong;
}

export interface ScoreSummary {
  totalScore: number;
  correctCount: number;
  /** Wrong answers, plus partly right ones (which still earn marks). */
  wrongCount: number;
  unattemptedCount: number;
}

export function computeScore(
  responses: Array<{
    questionType: 'SINGLE_CHOICE' | 'MULTI_CHOICE' | 'INTEGER';
    selected: SelectedAnswer | null;
    correct: CorrectAnswerSnapshot;
  }>,
  scheme: MarkingScheme = DEFAULT_SCHEME,
): ScoreSummary {
  let totalScore = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let unattemptedCount = 0;

  for (const r of responses) {
    const { isCorrect, points } = scoreResponse(r.questionType, r.selected, r.correct, scheme);
    totalScore += points;
    if (isCorrect === null) unattemptedCount++;
    else if (isCorrect) correctCount++;
    else wrongCount++;
  }

  return { totalScore, correctCount, wrongCount, unattemptedCount };
}

/**
 * Splits a result by section with the same rules as the total, so the
 * sections always add up to it. Returns [] unless there are 2+ sections:
 * one section would only repeat the total.
 */
export function computeSectionScores(
  questions: Array<{
    section: string | null;
    questionType: 'SINGLE_CHOICE' | 'MULTI_CHOICE' | 'INTEGER';
    selected: SelectedAnswer | null;
    correct: CorrectAnswerSnapshot;
  }>,
  scheme: MarkingScheme = DEFAULT_SCHEME,
): SectionScoreDto[] {
  const bySection = new Map<string, SectionScoreDto>();
  for (const q of questions) {
    if (!q.section) continue;
    let sec = bySection.get(q.section);
    if (!sec) {
      sec = { name: q.section, questionCount: 0, score: 0, maxScore: 0, correct: 0, wrong: 0, unattempted: 0 };
      bySection.set(q.section, sec);
    }
    const { isCorrect, points } = scoreResponse(q.questionType, q.selected, q.correct, scheme);
    sec.questionCount++;
    sec.maxScore += scheme.marksCorrect;
    sec.score += points;
    if (isCorrect === null) sec.unattempted++;
    else if (isCorrect) sec.correct++;
    else sec.wrong++;
  }
  return bySection.size >= 2 ? [...bySection.values()] : [];
}
