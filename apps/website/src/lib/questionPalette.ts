// Status of each question in the exam's question palette (desktop sidebar and
// the phone drawer share this, so both always show the same colours).
//
//   green      answered
//   yellow     marked for review (a dot shows it also has a saved answer,
//              which is still scored)
//   uncoloured not answered yet
import type { SelectedAnswer } from '../types/attempt';

export interface PaletteStatus {
  answered: boolean;
  marked: boolean;
}

export interface PaletteSummary {
  answered: number;
  marked: number;
  notAnswered: number;
  total: number;
}

export function isAnswered(answer: SelectedAnswer | null | undefined): boolean {
  if (!answer) return false;
  if (answer.type === 'integer') return answer.value !== null;
  return answer.optionIds.length > 0;
}

export function paletteStatus(
  questionId: string,
  responses: ReadonlyMap<string, SelectedAnswer | null>,
  markedIds: ReadonlySet<string>,
): PaletteStatus {
  return { answered: isAnswered(responses.get(questionId)), marked: markedIds.has(questionId) };
}

export function summarisePalette(
  questionIds: readonly string[],
  responses: ReadonlyMap<string, SelectedAnswer | null>,
  markedIds: ReadonlySet<string>,
): PaletteSummary {
  let answered = 0;
  let marked = 0;
  for (const id of questionIds) {
    if (isAnswered(responses.get(id))) answered++;
    if (markedIds.has(id)) marked++;
  }
  return { answered, marked, notAnswered: questionIds.length - answered, total: questionIds.length };
}
