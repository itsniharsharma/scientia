import { describe, it, expect } from 'vitest';
import { parseAnswerLine, parseAnswerSheet, showAnswer } from '../../teleService/telegram/telegram.answer-sheet';

describe('answer sheet', () => {
  it('reads the type from each answer', () => {
    const sheet = parseAnswerSheet('A\nB\nC D\n23\nC D B');
    expect(sheet).toEqual({
      ok: true,
      answers: [
        { type: 'SINGLE', answer: 'A' },
        { type: 'SINGLE', answer: 'B' },
        { type: 'MULTI', answer: 'CD' },
        { type: 'INTEGER', answer: '23' },
        { type: 'MULTI', answer: 'BCD' },
      ],
    });
  });

  it('digits are always integers, never option numbers', () => {
    expect(parseAnswerLine('2')).toEqual({ type: 'INTEGER', answer: '2' });
    expect(parseAnswerLine('0')).toEqual({ type: 'INTEGER', answer: '0' });
    expect(parseAnswerLine('-5')).toEqual({ type: 'INTEGER', answer: '-5' });
    expect(parseAnswerLine('007')).toEqual({ type: 'INTEGER', answer: '7' });
  });

  it('accepts lower case, commas, extra spaces and joined letters for multi', () => {
    expect(parseAnswerLine('  b ')).toEqual({ type: 'SINGLE', answer: 'B' });
    expect(parseAnswerLine('a,  c')).toEqual({ type: 'MULTI', answer: 'AC' });
    expect(parseAnswerLine('DA')).toEqual({ type: 'MULTI', answer: 'AD' });
    expect(parseAnswerLine('true')).toEqual({ type: 'TRUE_FALSE', answer: 'True' });
  });

  it('skips blank lines and handles Windows line ends', () => {
    const sheet = parseAnswerSheet('A\r\n\r\n  \r\n12\r\n');
    expect(sheet.ok && sheet.answers.map((a) => a.answer)).toEqual(['A', '12']);
  });

  it('rejects the whole message and names every bad answer', () => {
    const sheet = parseAnswerSheet('A\nE\n2.5\nA A\n1A');
    expect(sheet.ok).toBe(false);
    if (sheet.ok) return;
    expect(sheet.problems).toHaveLength(4);
    expect(sheet.problems[0]).toMatch(/^Answer 2 "E"/);
    expect(sheet.problems[1]).toMatch(/^Answer 3 "2.5": integer answers must be whole numbers/);
    expect(sheet.problems[2]).toMatch(/^Answer 4 "A A": an option is repeated/);
    expect(sheet.problems[3]).toMatch(/^Answer 5 "1A"/);
  });

  it('rejects numbers too large to store', () => {
    expect(typeof parseAnswerLine('99999999999')).toBe('string');
  });

  it('shows multi answers with gaps, as typed', () => {
    expect(showAnswer({ type: 'MULTI', answer: 'BCD' })).toBe('B C D');
    expect(showAnswer({ type: 'INTEGER', answer: '23' })).toBe('23');
  });
});
