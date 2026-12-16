export type TestStatus = 'DRAFT' | 'SCHEDULED' | 'COMPLETED';
export type QuestionType = 'SINGLE_CHOICE' | 'MULTI_CHOICE' | 'INTEGER';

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
  questionType: QuestionType;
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

// Subject / Chapter / Topic shapes returned by existing bank endpoints
export interface SubjectOption {
  id: string;
  name: string;
}

export interface ChapterOption {
  id: string;
  name: string;
  subjectId: string;
}

export interface TopicOption {
  id: string;
  name: string;
  chapterId: string;
}

export interface ReplacementPoolQuestion {
  id: string;
  questionText: string | null;
  questionImageUrl: string | null;
  latexContent: string | null;
  type: QuestionType;
  integerAnswer: number | null;
  appearanceCount: number;
  options: TestOptionSnapshot[];
}

// ─── Analytics ────────────────────────────────────────────────────────────────

export type IntegrityIncidentType = 'TAB_HIDDEN' | 'PAGE_EXIT' | 'FOCUS_LOST' | 'SCREENSHOT_KEY';

export interface IntegrityIncidentDto {
  type: IntegrityIncidentType;
  at: string;
  // null: never came back on that device / a screenshot shortcut
  durationSeconds: number | null;
}

export interface IntegritySummaryDto {
  flagged: boolean;
  tabSwitches: number;
  pageExits: number;
  focusLosses: number;
  screenshotAttempts: number;
  timeAwaySeconds: number;
  incidents: IntegrityIncidentDto[];
}

export interface TestAnalyticsStudentDto {
  // Missing from analytics cached before extra time shipped.
  attemptId?: string;
  username: string;
  score: number;
  status?: 'SUBMITTED' | 'EXPIRED';
  submittedAt?: string | null;
  integrity: IntegritySummaryDto;
}

export interface InProgressAttemptDto {
  attemptId: string;
  username: string;
  startedAt: string;
  deadline: string;
}

export interface TestAnalyticsDto {
  test: { id: string; name: string };
  summary: {
    highestScore: number | null;
    lowestScore: number | null;
    averageScore: number | null;
  };
  students: TestAnalyticsStudentDto[];
  inProgress?: InProgressAttemptDto[];
  /** Written after the test ended by students who missed it; not in the class results above. */
  lateAttempts?: LateAttemptDto[];
}

export interface LateAttemptDto {
  attemptId: string;
  username: string;
  score: number;
  submittedAt: string | null;
}

// ─── Uploaded papers ──────────────────────────────────────────────────────────

export interface PaperSummaryDto {
  id: string;
  name: string;
  /** Null for papers uploaded with sections. */
  subjectId: string | null;
  subjectName: string | null;
  /** Section names in question order; empty for older single-subject papers. */
  sections: string[];
  questionCount: number;
  pictureQuestions: number;
  // Picture questions not yet added from Telegram.
  pendingImages: number[];
  createdAt: string;
}
