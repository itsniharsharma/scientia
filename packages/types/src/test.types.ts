export type TestStatus = 'DRAFT' | 'SCHEDULED' | 'COMPLETED';

export interface TestOptionSnapshot {
  id: string;
  position: number;
  optionText: string | null;
  optionImageUrl: string | null;
  latexContent?: string | null;
  isCorrect: boolean;
}

export type CorrectAnswerSnapshot =
  | { type: 'integer'; value: number | null }
  | { type: 'choice'; optionIds: string[] };

export interface TestQuestionDto {
  id: string;
  testId: string;
  originalQuestionId: string | null;
  questionText: string | null;
  questionImageUrl: string | null;
  latexContent: string | null;
  questionType: 'SINGLE_CHOICE' | 'MULTI_CHOICE' | 'INTEGER';
  optionsJson: TestOptionSnapshot[];
  correctAnswerJson: CorrectAnswerSnapshot;
  position: number;
  /** Section of an uploaded paper ("Physics"); null on other tests. */
  section: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TestDto {
  id: string;
  name: string;
  teacherId: string;
  /** Null for a test made from an uploaded paper (it has sections instead). */
  subjectId: string | null;
  batchId: string | null;
  batchName: string | null;
  durationMinutes: number;
  scheduledAt: string;
  status: TestStatus;
  questionCount: number;
  /** Marking scheme: marks for a right answer, for a wrong one (≤ 0), partial marking. */
  marksCorrect: number;
  marksWrong: number;
  multiPartial: boolean;
  /**
   * True once any student has started. From then on questions can't be
   * added, removed or reordered and the schedule can't change; text and
   * answer-key fixes are still allowed (and re-score everyone).
   */
  locked: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TestWithQuestionsDto extends TestDto {
  questions: TestQuestionDto[];
}
