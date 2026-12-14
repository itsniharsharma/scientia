import { describe, it, expect } from 'vitest';
import {
  parsePaperFile,
  parseChoiceAnswer,
  toPaperQuestionRows,
  pictureQuestionContent,
  answerLabel,
  PaperFileError,
  type ParsedQuestion,
} from '../modules/papers/paper-file';

const base = (questions: unknown[]) => ({ name: 'Hydrocarbons #01', sections: ['Chemistry'], questions });
const numbered = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ number: i + 1, type: 'INTEGER', text: 'q', answer: 1 }));
const four = ['CH₄', 'C₂H₆', 'C₃H₈', 'C₄H₁₀'];

function problems(json: unknown): string[] {
  try {
    parsePaperFile(json);
  } catch (err) {
    if (err instanceof PaperFileError) return err.problems;
    throw err;
  }
  return [];
}

function transcribed(q: ParsedQuestion) {
  if (q.imageRequired) throw new Error(`Q${q.number} is a picture question`);
  return q;
}

let n = 0;
const makeId = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

describe('parseChoiceAnswer', () => {
  it('reads letters, 1-based numbers and lists in any common style', () => {
    expect(parseChoiceAnswer('B')).toEqual([1]);
    expect(parseChoiceAnswer('b')).toEqual([1]);
    expect(parseChoiceAnswer(2)).toEqual([1]);
    expect(parseChoiceAnswer('AC')).toEqual([0, 2]);
    expect(parseChoiceAnswer('a, c')).toEqual([0, 2]);
    expect(parseChoiceAnswer('(A) and (C)')).toEqual([0, 2]);
    expect(parseChoiceAnswer('13')).toEqual([0, 2]);
    expect(parseChoiceAnswer([3, 1])).toEqual([0, 2]);
    expect(parseChoiceAnswer(['C', 'A', 'C'])).toEqual([0, 2]);
  });

  it('rejects anything that is not an option reference', () => {
    expect(() => parseChoiceAnswer('X')).toThrow();
    expect(() => parseChoiceAnswer(7)).toThrow();
    expect(() => parseChoiceAnswer('0')).toThrow();
  });
});

describe('parsePaperFile', () => {
  it('parses every question kind and sorts by number', () => {
    const paper = parsePaperFile(
      base([
        { number: 3, type: 'INTEGER', text: 'How many σ bonds in ethene?', answer: 5 },
        { number: 1, type: 'SINGLE_CHOICE', text: 'Simplest alkane?', options: four, answer: 'A' },
        { number: 2, type: 'MULTI_CHOICE', text: 'Which are gases?', options: four, answer: 'ABC' },
        { number: 4, image: true },
        { number: 5, type: 'SINGLE_CHOICE', latex: '\\ce{CH3-CH=CH2 + HBr ->}', options: [{ latex: '\\ce{CH3CHBrCH3}' }, 'x'], answer: 1 },
      ]),
    );
    expect(paper.questions.map((q) => q.number)).toEqual([1, 2, 3, 4, 5]);
    expect(transcribed(paper.questions[1]).answer).toEqual([0, 1, 2]);
    expect(paper.questions[2]).toMatchObject({ questionType: 'INTEGER', answer: 5, options: [] });
    expect(transcribed(paper.questions[4]).options[0]).toEqual({ optionText: null, latexContent: '\\ce{CH3CHBrCH3}' });
  });

  it('keeps nothing of a picture question but its number', () => {
    const paper = parsePaperFile(base([{ number: 4, image: true }]));
    expect(paper.questions).toEqual([{ number: 4, imageRequired: true, section: 'Chemistry' }]);
  });

  it('refuses a picture question that carries a type, answer or text', () => {
    for (const extra of [{ answer: 'B' }, { type: 'SINGLE_CHOICE' }, { text: 'q' }, { options: four }]) {
      expect(problems(base([{ number: 7, image: true, ...extra }]))).toEqual([
        'Q7: a picture question takes only "number" and "image" — its type and answer are set in Telegram',
      ]);
    }
  });

  it('catches transcription mistakes, all at once, by question number', () => {
    const found = problems(
      base([
        { number: 1, type: 'SINGLE_CHOICE', text: 'q', options: four, answer: 'E' },
        { number: 2, type: 'SINGLE_CHOICE', text: 'q', options: four, answer: 'AB' },
        { number: 2, type: 'INTEGER', text: 'q', answer: 'B' },
        { number: 4, type: 'MULTI_CHOICE', options: four, answer: 'A' },
        { number: 5, text: 'q', options: four, answer: 'A' },
        { number: 6, type: 'SINGLE_CHOICE', text: 'q', answer: 'A' },
        { number: 7, type: 'INTEGER', text: 'q', options: four, answer: 3 },
        { number: 8, type: 'SINGLE_CHOICE', text: 'q', options: four },
      ]),
    );
    expect(found).toEqual([
      'Q1: answer E but the question has only 4 options',
      'Q2: SINGLE_CHOICE needs exactly one correct option, got 2 — use MULTI_CHOICE?',
      'Q2: question number appears more than once',
      'Q2: INTEGER answer must be a whole number, got "B"',
      'Q4: needs "text" or "latex" (or "image": true if it is a picture)',
      'Q5: needs "type" (or "image": true if it is a picture)',
      'Q6: SINGLE_CHOICE needs "options"',
      'Q7: INTEGER questions have no options',
      'Q8: needs "answer"',
    ]);
  });

  it('reports schema errors with the question number, not an array index', () => {
    const found = problems(base([{ number: 9, type: 'TRUE_FALSE', text: 'q', answer: 'A' }]));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/^Q9\.type: /);
  });

  it('rejects unknown fields so typos are not silently dropped', () => {
    expect(problems(base([{ number: 1, type: 'INTEGER', text: 'q', answer: 1, answr: 2 }]))[0]).toMatch(/^Q1: /);
    expect(problems({ ...base([]), name: '' }).length).toBeGreaterThan(0);
  });
});

describe('sections', () => {
  it('splits questions in number order; the last section takes the rest', () => {
    const questions = numbered(10).reverse();
    const paper = parsePaperFile({
      name: 'NEET Mock',
      sections: [{ name: 'Physics', count: 3 }, { name: 'Chemistry', count: 3 }, { name: 'Biology' }],
      questions,
    });
    expect(paper.sections).toEqual([
      { name: 'Physics', from: 1, to: 3, count: 3 },
      { name: 'Chemistry', from: 4, to: 6, count: 3 },
      { name: 'Biology', from: 7, to: 10, count: 4 },
    ]);
    expect(paper.questions.map((q) => q.section)).toEqual([
      'Physics', 'Physics', 'Physics', 'Chemistry', 'Chemistry', 'Chemistry', 'Biology', 'Biology', 'Biology', 'Biology',
    ]);
    // The rows saved for the paper carry the section too.
    expect(toPaperQuestionRows(paper.questions, makeId).map((r) => r.section)[6]).toBe('Biology');
  });

  it('a single-subject paper is one section, with or without a count', () => {
    expect(parsePaperFile({ name: 'P', sections: ['Chemistry'], questions: numbered(4) }).sections).toEqual([
      { name: 'Chemistry', from: 1, to: 4, count: 4 },
    ]);
    expect(parsePaperFile({ name: 'P', sections: [{ name: 'Chemistry', count: 4 }], questions: numbered(4) }).sections).toHaveLength(1);
  });

  it('refuses sections that do not fit the questions', () => {
    const file = (sections: unknown[]) => ({ name: 'P', sections, questions: numbered(10) });
    expect(problems(file([{ name: 'Physics' }, { name: 'Chemistry' }]))).toEqual([
      'sections: "Physics" needs a "count" — only the last section may leave it out',
    ]);
    expect(problems(file([{ name: 'Physics', count: 4 }, { name: 'Chemistry', count: 5 }]))).toEqual([
      'sections: counts add up to 9 but the paper has 10 questions',
    ]);
    expect(problems(file([{ name: 'Physics', count: 10 }, { name: 'Chemistry' }]))).toEqual([
      'sections: the counts before "Chemistry" already cover 10 of 10 questions, leaving none for "Chemistry"',
    ]);
    expect(problems(file([{ name: 'Physics', count: 5 }, 'physics']))).toEqual([
      'sections: "physics" is listed more than once',
    ]);
    expect(problems(file([])).length).toBe(1);
  });

  it('tells an old-format file to use sections instead of subject', () => {
    expect(problems({ name: 'P', subject: 'Chemistry', questions: numbered(2) })[0]).toMatch(/no longer take "subject"/);
  });
});

describe('toPaperQuestionRows', () => {
  it('builds the same snapshot shapes tests use, with 1-based positions', () => {
    const [choice, integer, picture] = toPaperQuestionRows(
      parsePaperFile(
        base([
          { number: 1, type: 'MULTI_CHOICE', text: 'q', options: four, answer: 'BD' },
          { number: 2, type: 'INTEGER', text: 'q', answer: -3 },
          { number: 3, image: true },
        ]),
      ).questions,
      makeId,
    );
    const options = choice.optionsJson!;
    expect(options.map((o) => [o.position, o.isCorrect])).toEqual([
      [1, false],
      [2, true],
      [3, false],
      [4, true],
    ]);
    expect(choice.correctAnswerJson).toEqual({ type: 'choice', optionIds: [options[1].id, options[3].id] });
    expect(answerLabel(choice)).toBe('B, D');
    expect(integer.correctAnswerJson).toEqual({ type: 'integer', value: -3 });
    expect(answerLabel(integer)).toBe('-3');
    // A picture question is an empty slot: no type, options or answer.
    expect(picture).toEqual({
      number: 3,
      section: 'Chemistry',
      imageRequired: true,
      questionType: null,
      questionText: null,
      latexContent: null,
      optionsJson: null,
      correctAnswerJson: null,
    });
  });
});

describe('pictureQuestionContent (filled from Telegram)', () => {
  it('single / multiple correct: options A–D, 1-based', () => {
    const single = pictureQuestionContent('SINGLE', 'C', makeId);
    expect(single.questionType).toBe('SINGLE_CHOICE');
    expect(single.optionsJson.map((o) => [o.position, o.optionText, o.isCorrect])).toEqual([
      [1, 'Option A', false],
      [2, 'Option B', false],
      [3, 'Option C', true],
      [4, 'Option D', false],
    ]);
    expect(answerLabel(single)).toBe('C');

    const multi = pictureQuestionContent('MULTI', 'ABD', makeId);
    expect(multi.questionType).toBe('MULTI_CHOICE');
    expect(answerLabel(multi)).toBe('A, B, D');
    expect(multi.correctAnswerJson).toEqual({
      type: 'choice',
      optionIds: [multi.optionsJson[0].id, multi.optionsJson[1].id, multi.optionsJson[3].id],
    });
  });

  it('integer and true/false', () => {
    expect(pictureQuestionContent('INTEGER', '-5', makeId)).toEqual({
      questionType: 'INTEGER',
      optionsJson: [],
      correctAnswerJson: { type: 'integer', value: -5 },
    });
    const tf = pictureQuestionContent('TRUE_FALSE', 'False', makeId);
    expect(tf.questionType).toBe('SINGLE_CHOICE');
    expect(tf.optionsJson.map((o) => o.optionText)).toEqual(['True', 'False']);
    expect(answerLabel(tf)).toBe('False');
  });
});
