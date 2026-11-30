// How a teacher states a question's type and answer in Telegram — shared by
// question-bank uploads (telegram.handlers.ts) and uploaded papers
// (telegram.paper.ts) so both accept exactly the same input.
import type { UploadQuestionType } from '../types';

export function typeLabel(type: UploadQuestionType): string {
  const map: Record<UploadQuestionType, string> = {
    SINGLE:     'Single Correct',
    MULTI:      'Multiple Correct',
    INTEGER:    'Integer',
    TRUE_FALSE: 'True / False',
  };
  return map[type];
}

export function getAnswerFormatHint(type: UploadQuestionType): string {
  const map: Record<UploadQuestionType, string> = {
    SINGLE:     'Type the correct option: <b>1</b>, <b>2</b>, <b>3</b>, or <b>4</b>\n<i>(A, B, C, D also accepted)</i>',
    MULTI:      'Type all correct options without spaces, e.g. <b>12</b> or <b>134</b>\n<i>(letters like ABD also accepted)</i>',
    INTEGER:    'Type the correct whole number, e.g. <b>42</b> or <b>-5</b>',
    TRUE_FALSE: 'Type <b>True</b> or <b>False</b>',
  };
  return map[type];
}

// Maps 1–4 to A–D so downstream code (buildOptions) always receives letters
function digitToLetter(c: string): string {
  return { '1': 'A', '2': 'B', '3': 'C', '4': 'D' }[c] ?? c;
}

export function normalizeAnswer(type: UploadQuestionType, raw: string): string {
  const a = raw.trim().toUpperCase();
  if (type === 'SINGLE') return digitToLetter(a);
  // Deduplicate, convert digits, sort alphabetically (e.g. "31B" → "ABC")
  if (type === 'MULTI')  return [...new Set(a.split('').map(digitToLetter))].sort().join('');
  if (type === 'TRUE_FALSE') return a.charAt(0) + a.slice(1).toLowerCase();
  return a; // INTEGER: preserve as-is
}
