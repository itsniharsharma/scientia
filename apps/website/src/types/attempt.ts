import type { InstituteRefDto } from './organisation';
import type { CorrectAnswerSnapshot } from './test';

export type AttemptStatus = 'IN_PROGRESS' | 'SUBMITTED' | 'EXPIRED';

export type SelectedAnswer =
  | { type: 'choice'; optionIds: string[] }
  | { type: 'integer'; value: number | null };

export interface ResponseDto {
  id: string;
  attemptId: string;
  testQuestionId: string;
  selectedAnswerJson: SelectedAnswer | null;
  isCorrect: boolean | null;
  answeredAt: string | null;
  markedForReview: boolean;
}

export interface AttemptDto {
  id: string;
  studentId: string;
  testId: string;
  startedAt: string;
  submittedAt: string | null;
  status: AttemptStatus;
  score: number | null;
  correctCount: number | null;
  wrongCount: number | null;
  unattemptedCount: number | null;
  /** When this student's time runs out: the test's end, or for a late attempt the full duration from its start. */
  deadline: string;
  /** Written after the test ended (the student missed it): not counted in the class results. */
  isLate?: boolean;
}

export interface MarkingScheme {
  marksCorrect: number;
  /** Usually negative, e.g. -1. */
  marksWrong: number;
  /** Multi-correct: +1 per correct option picked, if no wrong option is picked. */
  multiPartial: boolean;
}

export interface AttemptTestMeta extends MarkingScheme {
  id: string;
  name: string;
  durationMinutes: number;
  scheduledAt: string;
  /** End of the test window for everyone (scheduledAt + duration). */
  endsAt: string;
  questionCount: number;
  maxScore: number;
}

/** An option as a student sees it during the exam: never says which is correct. */
export interface ExamOptionDto {
  id: string;
  position: number;
  optionText: string | null;
  optionImageUrl: string | null;
  latexContent?: string | null;
}

/** A question as a student sees it during the exam: no answer key. */
export interface ExamQuestionDto {
  id: string;
  position: number;
  questionText: string | null;
  questionImageUrl: string | null;
  latexContent: string | null;
  questionType: 'SINGLE_CHOICE' | 'MULTI_CHOICE' | 'INTEGER';
  optionsJson: ExamOptionDto[];
  /** Section of an uploaded paper ("Physics"); null on other tests. */
  section: string | null;
}

/** One section's result, for tests made from a paper with 2+ sections. */
export interface SectionScoreDto {
  name: string;
  questionCount: number;
  score: number;
  maxScore: number;
  correct: number;
  wrong: number;
  unattempted: number;
}

export interface AttemptWithDetailsDto extends AttemptDto {
  test: AttemptTestMeta;
  questions: ExamQuestionDto[];
  responses: ResponseDto[];
  /** Server clock when this was sent, so the exam timer never trusts the device clock. */
  serverNow: string;
  /** When answers and solutions can be viewed: once the test is over for everyone. */
  reviewAvailableAt: string;
  /** Per-section result once submitted; empty unless the test has 2+ sections. */
  sections: SectionScoreDto[];
}

export interface ScheduledTestDto {
  id: string;
  name: string;
  batchName: string | null;
  scheduledAt: string;
  durationMinutes: number;
  questionCount: number;
  attempted: boolean;
  attemptId: string | null;
  attemptStatus: AttemptStatus | null;
  /** End of the window for this student: the test's end, or a late attempt's own deadline. */
  endsAt: string;
  /** Over for the class and the student never wrote it on time; they may still write it late. */
  missed?: boolean;
  marksCorrect: number;
  marksWrong: number;
  multiPartial: boolean;
  institute: InstituteRefDto | null;
}

export interface AttemptSummaryDto extends AttemptDto {
  testName: string;
  questionCount: number;
  institute: InstituteRefDto | null;
}

export interface StudentDashboardDto {
  upcomingTests: ScheduledTestDto[];
  /** Most recently missed first, at most a few; `missedCount` is the total. */
  missedTests?: ScheduledTestDto[];
  missedCount?: number;
  recentAttempts: AttemptSummaryDto[];
  stats: {
    totalAttempts: number;
    averageScore: number | null;
  };
}

// ─── Attempt Review ───────────────────────────────────────────────────────────

export interface ReviewOption {
  id: string;
  position: number;
  optionText: string | null;
  optionImageUrl: string | null;
  latexContent: string | null;
  isCorrect: boolean;
  wasSelected: boolean;
}

export interface ReviewQuestion {
  id: string;
  position: number;
  questionText: string | null;
  questionImageUrl: string | null;
  latexContent: string | null;
  questionType: 'SINGLE_CHOICE' | 'MULTI_CHOICE' | 'INTEGER';
  options: ReviewOption[];
  selectedAnswer: SelectedAnswer | null;
  correctAnswer: CorrectAnswerSnapshot;
  status: 'correct' | 'partial' | 'wrong' | 'skipped';
  /** Marks this answer earned under the test's scheme. */
  points: number;
  /** Section of an uploaded paper; null on other tests. */
  section: string | null;
}

export interface AttemptReviewDto {
  attempt: {
    id: string;
    score: number | null;
    correctCount: number | null;
    wrongCount: number | null;
    unattemptedCount: number | null;
    submittedAt: string | null;
    testName: string;
    maxScore: number;
  };
  questions: ReviewQuestion[];
}
