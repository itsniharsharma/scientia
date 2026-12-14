import { describe, it, expect } from 'vitest';
import { scoreResponse, computeScore, computeSectionScores } from '../modules/attempts/score.service';

describe('scoreResponse', () => {
  it('scores a correct single-choice answer', () => {
    const result = scoreResponse(
      'SINGLE_CHOICE',
      { type: 'choice', optionIds: ['opt-a'] },
      { type: 'choice', optionIds: ['opt-a'] },
    );
    expect(result.isCorrect).toBe(true);
    expect(result.points).toBe(4);
  });

  it('scores a wrong single-choice answer', () => {
    const result = scoreResponse(
      'SINGLE_CHOICE',
      { type: 'choice', optionIds: ['opt-b'] },
      { type: 'choice', optionIds: ['opt-a'] },
    );
    expect(result.isCorrect).toBe(false);
    expect(result.points).toBe(-1);
  });

  it('scores an unattempted single-choice as 0', () => {
    const result = scoreResponse('SINGLE_CHOICE', null, { type: 'choice', optionIds: ['opt-a'] });
    expect(result.isCorrect).toBeNull();
    expect(result.points).toBe(0);
  });

  it('scores a correct integer answer', () => {
    const result = scoreResponse(
      'INTEGER',
      { type: 'integer', value: 42 },
      { type: 'integer', value: 42 },
    );
    expect(result.isCorrect).toBe(true);
    expect(result.points).toBe(4);
  });

  it('scores a wrong integer answer', () => {
    const result = scoreResponse(
      'INTEGER',
      { type: 'integer', value: 99 },
      { type: 'integer', value: 42 },
    );
    expect(result.isCorrect).toBe(false);
    expect(result.points).toBe(-1);
  });

  it('scores a fully-correct multi-choice answer', () => {
    const result = scoreResponse(
      'MULTI_CHOICE',
      { type: 'choice', optionIds: ['a', 'b'] },
      { type: 'choice', optionIds: ['a', 'b'] },
    );
    expect(result.isCorrect).toBe(true);
    expect(result.points).toBe(4);
  });

  it('scores a partially-correct multi-choice as wrong', () => {
    const result = scoreResponse(
      'MULTI_CHOICE',
      { type: 'choice', optionIds: ['a'] },
      { type: 'choice', optionIds: ['a', 'b'] },
    );
    expect(result.isCorrect).toBe(false);
  });
});

describe('computeScore', () => {
  it('computes aggregate scores correctly', () => {
    const inputs = [
      {
        questionType: 'SINGLE_CHOICE' as const,
        selected: { type: 'choice' as const, optionIds: ['a'] },
        correct: { type: 'choice' as const, optionIds: ['a'] },
      },
      {
        questionType: 'SINGLE_CHOICE' as const,
        selected: { type: 'choice' as const, optionIds: ['b'] },
        correct: { type: 'choice' as const, optionIds: ['a'] },
      },
      {
        questionType: 'SINGLE_CHOICE' as const,
        selected: null,
        correct: { type: 'choice' as const, optionIds: ['a'] },
      },
    ];

    const result = computeScore(inputs);
    expect(result.correctCount).toBe(1);
    expect(result.wrongCount).toBe(1);
    expect(result.unattemptedCount).toBe(1);
    expect(result.totalScore).toBe(3); // 4 - 1 + 0 = 3
  });
});

describe('marking scheme', () => {
  const multi = { type: 'choice' as const, optionIds: ['a', 'b', 'c'] };
  const scheme = { marksCorrect: 4, marksWrong: -2, multiPartial: true };

  it('uses the test\'s own marks for right and wrong answers', () => {
    expect(scoreResponse('SINGLE_CHOICE', { type: 'choice', optionIds: ['x'] }, { type: 'choice', optionIds: ['x'] }, { marksCorrect: 3, marksWrong: 0, multiPartial: false }).points).toBe(3);
    expect(scoreResponse('SINGLE_CHOICE', { type: 'choice', optionIds: ['y'] }, { type: 'choice', optionIds: ['x'] }, { marksCorrect: 3, marksWrong: 0, multiPartial: false }).points).toBe(0);
  });

  it('gives +1 per correct option when partial marking is on and no wrong option is picked', () => {
    const r = scoreResponse('MULTI_CHOICE', { type: 'choice', optionIds: ['a', 'b'] }, multi, scheme);
    expect(r.points).toBe(2);
    expect(r.isCorrect).toBe(false);
  });

  it('still gives full marks for all correct options, and the penalty for any wrong option', () => {
    expect(scoreResponse('MULTI_CHOICE', { type: 'choice', optionIds: ['a', 'b', 'c'] }, multi, scheme).points).toBe(4);
    expect(scoreResponse('MULTI_CHOICE', { type: 'choice', optionIds: ['a', 'd'] }, multi, scheme).points).toBe(-2);
  });

  it('gives no partial credit when the test has partial marking off', () => {
    expect(scoreResponse('MULTI_CHOICE', { type: 'choice', optionIds: ['a'] }, multi, { ...scheme, multiPartial: false }).points).toBe(-2);
  });
});

describe('computeSectionScores', () => {
  const choice = (correct: string, picked: string[] | null, section: string | null) => ({
    section,
    questionType: 'SINGLE_CHOICE' as const,
    correct: { type: 'choice' as const, optionIds: [correct] },
    selected: picked === null ? null : { type: 'choice' as const, optionIds: picked },
  });

  it('splits the result by section, adding up to the total', () => {
    const qs = [
      choice('a', ['a'], 'Physics'),
      choice('a', ['b'], 'Physics'),
      choice('a', null, 'Physics'),
      choice('a', ['a'], 'Chemistry'),
      choice('a', ['a'], 'Chemistry'),
    ];
    const sections = computeSectionScores(qs);
    expect(sections).toEqual([
      { name: 'Physics', questionCount: 3, score: 3, maxScore: 12, correct: 1, wrong: 1, unattempted: 1 },
      { name: 'Chemistry', questionCount: 2, score: 8, maxScore: 8, correct: 2, wrong: 0, unattempted: 0 },
    ]);
    expect(sections.reduce((t, s) => t + s.score, 0)).toBe(computeScore(qs).totalScore);
  });

  it('uses the test’s marking scheme', () => {
    const [phy] = computeSectionScores(
      [choice('a', ['b'], 'Physics'), choice('a', ['a'], 'Biology')],
      { marksCorrect: 3, marksWrong: -2, multiPartial: false },
    );
    expect(phy).toMatchObject({ score: -2, maxScore: 3, wrong: 1 });
  });

  it('returns nothing for one section or older tests without sections', () => {
    expect(computeSectionScores([choice('a', ['a'], 'Chemistry'), choice('a', null, 'Chemistry')])).toEqual([]);
    expect(computeSectionScores([choice('a', ['a'], null), choice('a', null, null)])).toEqual([]);
  });
});
