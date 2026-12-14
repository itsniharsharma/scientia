import { describe, it, expect, beforeEach, vi } from 'vitest';

const tx = {
  test: { create: vi.fn() },
  testQuestion: { createMany: vi.fn() },
  paper: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
  paperQuestion: { deleteMany: vi.fn(), createMany: vi.fn() },
};

vi.mock('../lib/prisma', () => ({
  prisma: {
    paper: { findUnique: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() },
    paperQuestion: { updateMany: vi.fn() },
    batch: { findUnique: vi.fn() },
    $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  },
}));
vi.mock('../shared/cache', () => ({
  invalidate: vi.fn(),
  CACHE_KEYS: { teacherTests: (id: string) => `teacher:${id}:tests` },
}));
vi.mock('../modules/tests/tests.service', () => ({
  getTest: vi.fn(async (id: string) => ({ id })),
}));

import { prisma } from '../lib/prisma';
import { invalidate } from '../shared/cache';
import {
  createTestFromPaper,
  importPaper,
  listPapers,
  fillPictureQuestion,
  getPictureSlots,
} from '../modules/papers/papers.service';
import { parsePaperFile, pictureQuestionContent } from '../modules/papers/paper-file';
import { ForbiddenError, UnprocessableError, ConflictError, NotFoundError } from '../shared/errors';

const mock = <T>(fn: T) => fn as unknown as ReturnType<typeof vi.fn>;

const opt = (id: string, position: number, isCorrect: boolean) => ({
  id, position, optionText: `o${position}`, optionImageUrl: null, latexContent: null, isCorrect,
});

const question = (number: number, extra: Record<string, unknown> = {}) => ({
  id: `pq-${number}`,
  number,
  questionType: 'SINGLE_CHOICE',
  questionText: `Q${number} text`,
  questionImageUrl: null,
  latexContent: null,
  imageRequired: false,
  optionsJson: [opt('a', 1, false), opt('b', 2, true)],
  correctAnswerJson: { type: 'choice', optionIds: ['b'] },
  section: null,
  ...extra,
});

// A picture question still waiting for Telegram: number only.
const emptySlot = (number: number) =>
  question(number, { imageRequired: true, questionType: null, questionText: null, optionsJson: null, correctAnswerJson: null });
// The same slot once filled from Telegram.
const filledSlot = (number: number) =>
  question(number, { imageRequired: true, questionText: null, questionImageUrl: `https://img/${number}.webp` });

const input = { name: 'Unit Test 1', durationMinutes: 60, scheduledAt: '2026-12-05T04:30:00.000Z' };

describe('createTestFromPaper', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tx.test.create.mockResolvedValue({ id: 'test-1' });
  });

  it('copies every question, in number order, into a DRAFT test', async () => {
    mock(prisma.paper.findUnique).mockResolvedValue({
      id: 'p1', teacherId: 't1', subjectId: 'chem',
      questions: [question(1), filledSlot(2), question(5, { section: 'Biology' })],
    });

    const result = await createTestFromPaper('t1', 'p1', input);

    expect(tx.test.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: 'Unit Test 1', teacherId: 't1', subjectId: 'chem', batchId: null,
        durationMinutes: 60, status: 'DRAFT', scheduledAt: new Date(input.scheduledAt),
      }),
    });
    const rows = tx.testQuestion.createMany.mock.calls[0][0].data;
    expect(rows.map((r: { position: number; questionText: string | null }) => [r.position, r.questionText])).toEqual([
      [1, 'Q1 text'], [2, null], [3, 'Q5 text'],
    ]);
    expect(rows[1]).toMatchObject({
      testId: 'test-1', originalQuestionId: null, questionImageUrl: 'https://img/2.webp',
      questionType: 'SINGLE_CHOICE', correctAnswerJson: { type: 'choice', optionIds: ['b'] },
    });
    expect(rows[2].section).toBe('Biology');
    expect(rows[0].section).toBeNull();
    expect(invalidate).toHaveBeenCalledWith('teacher:t1:tests');
    expect(result).toEqual({ id: 'test-1' });
  });

  it('refuses while picture questions have not been added from Telegram', async () => {
    mock(prisma.paper.findUnique).mockResolvedValue({
      id: 'p1', teacherId: 't1', subjectId: 'chem',
      questions: [question(1), emptySlot(7), emptySlot(15)],
    });
    const err = await createTestFromPaper('t1', 'p1', input).catch((e) => e);
    expect(err).toBeInstanceOf(UnprocessableError);
    expect(err.message).toBe('Q7, Q15 still need to be added from Telegram with /paper first.');
    expect(tx.test.create).not.toHaveBeenCalled();
  });

  it('treats a slot with a photo but no type/answer as not added', async () => {
    mock(prisma.paper.findUnique).mockResolvedValue({
      id: 'p1', teacherId: 't1', subjectId: 'chem',
      questions: [{ ...emptySlot(7), questionImageUrl: 'https://img/7.webp' }],
    });
    await expect(createTestFromPaper('t1', 'p1', input)).rejects.toThrow('Q7 still needs to be added');
  });

  it('only lets the owner use a paper, and only into their own batch', async () => {
    mock(prisma.paper.findUnique).mockResolvedValue({ id: 'p1', teacherId: 'other', subjectId: 'chem', questions: [question(1)] });
    await expect(createTestFromPaper('t1', 'p1', input)).rejects.toBeInstanceOf(ForbiddenError);

    mock(prisma.paper.findUnique).mockResolvedValue({ id: 'p1', teacherId: 't1', subjectId: 'chem', questions: [question(1)] });
    mock(prisma.batch.findUnique).mockResolvedValue({ teacherId: 'other' });
    await expect(
      createTestFromPaper('t1', 'p1', { ...input, batchId: 'cjld2cjxh0000qzrmn831i7rn' }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(tx.test.create).not.toHaveBeenCalled();

    mock(prisma.paper.findUnique).mockResolvedValue(null);
    await expect(createTestFromPaper('t1', 'p1', input)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('importPaper', () => {
  const paper = parsePaperFile({
    name: 'Hydrocarbons #01',
    sections: [{ name: 'Physics', count: 1 }, 'Chemistry'],
    questions: [
      { number: 1, type: 'SINGLE_CHOICE', text: 'q1', options: ['a', 'b', 'c', 'd'], answer: 'B' },
      { number: 2, image: true },
      { number: 3, image: true },
    ],
  });

  beforeEach(() => {
    vi.clearAllMocks();
    tx.paper.create.mockResolvedValue({ id: 'new-paper' });
  });

  it('saves picture questions as empty slots — no type, no answer', async () => {
    tx.paper.findUnique.mockResolvedValue(null);
    const result = await importPaper({ teacherId: 't1', paper, replace: false });
    expect(result).toEqual({ paperId: 'new-paper', replaced: false, keptPictures: [], pendingPictures: [2, 3] });
    const rows = tx.paperQuestion.createMany.mock.calls[0][0].data;
    expect(rows).toHaveLength(3);
    expect(tx.paper.create).toHaveBeenCalledWith({ data: { teacherId: 't1', subjectId: null, name: 'Hydrocarbons #01' } });
    expect(rows[1]).toEqual({
      paperId: 'new-paper', number: 2, section: 'Chemistry', imageRequired: true, questionType: null,
      questionText: null, latexContent: null, optionsJson: undefined, correctAnswerJson: undefined,
    });
    expect(rows[0]).toMatchObject({ number: 1, section: 'Physics', questionType: 'SINGLE_CHOICE', questionText: 'q1' });
  });

  it('will not overwrite an existing paper unless asked', async () => {
    tx.paper.findUnique.mockResolvedValue({ id: 'old', questions: [] });
    await expect(importPaper({ teacherId: 't1', paper, replace: false })).rejects.toBeInstanceOf(ConflictError);
    expect(tx.paperQuestion.deleteMany).not.toHaveBeenCalled();
  });

  it('a corrected re-import keeps picture questions already added from Telegram', async () => {
    tx.paper.findUnique.mockResolvedValue({ id: 'old', questions: [filledSlot(2), emptySlot(3)] });
    const result = await importPaper({ teacherId: 't1', paper, replace: true });
    expect(result).toEqual({ paperId: 'old', replaced: true, keptPictures: [2], pendingPictures: [3] });
    expect(tx.paperQuestion.deleteMany).toHaveBeenCalledWith({ where: { paperId: 'old' } });
    const rows = tx.paperQuestion.createMany.mock.calls[0][0].data;
    expect(rows[1]).toMatchObject({
      number: 2, section: 'Chemistry', imageRequired: true, questionType: 'SINGLE_CHOICE',
      questionImageUrl: 'https://img/2.webp', correctAnswerJson: { type: 'choice', optionIds: ['b'] },
    });
    expect(rows[2]).toMatchObject({ number: 3, questionType: null });
  });
});

describe('papers for the website and Telegram', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lists papers with the picture questions still missing', async () => {
    mock(prisma.paper.findMany).mockResolvedValue([
      {
        id: 'p1', name: 'P', subjectId: 'chem', subject: { name: 'Chemistry' }, createdAt: new Date('2026-11-30T00:00:00Z'),
        questions: [question(1), filledSlot(2), emptySlot(3)],
      },
      {
        id: 'p2', name: 'NEET', subjectId: null, subject: null, createdAt: new Date('2026-12-15T00:00:00Z'),
        questions: [
          { ...question(1), section: 'Physics' },
          { ...question(2), section: 'Physics' },
          { ...question(3), section: 'Biology' },
        ],
      },
    ]);
    expect(await listPapers('t1')).toEqual([
      {
        id: 'p1', name: 'P', subjectId: 'chem', subjectName: 'Chemistry', sections: [],
        questionCount: 3, pictureQuestions: 2, pendingImages: [3], createdAt: '2026-11-30T00:00:00.000Z',
      },
      {
        id: 'p2', name: 'NEET', subjectId: null, subjectName: null, sections: ['Physics', 'Biology'],
        questionCount: 3, pictureQuestions: 0, pendingImages: [], createdAt: '2026-12-15T00:00:00.000Z',
      },
    ]);
    expect(mock(prisma.paper.findMany).mock.calls[0][0].where).toEqual({ teacherId: 't1' });
  });

  it('describes picture-question slots', async () => {
    mock(prisma.paper.findFirst).mockResolvedValue({ name: 'P', questions: [emptySlot(7), filledSlot(9)] });
    expect(await getPictureSlots('p1', 't1')).toEqual({
      name: 'P',
      slots: [
        { id: 'pq-7', number: 7, filled: false, summary: null },
        { id: 'pq-9', number: 9, filled: true, summary: 'single correct · B' },
      ],
    });
    expect(mock(prisma.paper.findFirst).mock.calls[0][0].where).toEqual({ id: 'p1', teacherId: 't1' });
  });

  it('fills a slot with photo, type and answer — only on the teacher’s own paper', async () => {
    mock(prisma.paperQuestion.updateMany).mockResolvedValue({ count: 1 });
    const content = pictureQuestionContent('INTEGER', '6', () => 'id');
    await fillPictureQuestion('pq-7', 't1', { ...content, imageUrl: 'https://img/7.webp' });
    expect(mock(prisma.paperQuestion.updateMany).mock.calls[0][0]).toEqual({
      where: { id: 'pq-7', imageRequired: true, paper: { teacherId: 't1' } },
      data: {
        questionImageUrl: 'https://img/7.webp',
        questionType: 'INTEGER',
        optionsJson: [],
        correctAnswerJson: { type: 'integer', value: 6 },
      },
    });

    mock(prisma.paperQuestion.updateMany).mockResolvedValue({ count: 0 });
    await expect(fillPictureQuestion('pq-7', 'other', { ...content, imageUrl: 'x' })).rejects.toBeInstanceOf(NotFoundError);
  });
});
