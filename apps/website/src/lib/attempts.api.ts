import { api } from './axios';
import { withBackendWake } from './api-error';
import { wakeBackend } from './backend-wake';
import type {
  AttemptWithDetailsDto,
  AttemptDto,
  ResponseDto,
  SelectedAnswer,
  ScheduledTestDto,
  StudentDashboardDto,
  AttemptReviewDto,
} from '../types/attempt';
import type { IntegrityEvent } from './exam-integrity';

// Starting is safe to repeat (the server returns the attempt already open), so
// it is retried through a backend that is waking up, even with no response.
export async function startAttempt(testId: string): Promise<AttemptWithDetailsDto> {
  return withBackendWake(
    async () => (await api.post<AttemptWithDetailsDto>('/attempts', { testId })).data,
    wakeBackend,
    { retryOnNoResponse: true },
  );
}

export async function getAttempt(attemptId: string): Promise<AttemptWithDetailsDto> {
  const res = await api.get<AttemptWithDetailsDto>(`/attempts/${attemptId}`);
  return res.data;
}

// Short timeout: a save stuck on a bad connection must fail fast so the
// answer outbox can retry it, instead of holding up everything behind it.
export const SAVE_TIMEOUT_MS = 12_000;

export async function saveResponses(
  attemptId: string,
  responses: { testQuestionId: string; selectedAnswerJson: SelectedAnswer | null; markedForReview?: boolean }[],
): Promise<ResponseDto[]> {
  const res = await api.put<ResponseDto[]>(
    `/attempts/${attemptId}/responses`,
    { responses },
    { timeout: SAVE_TIMEOUT_MS },
  );
  return res.data;
}

export async function submitAttempt(attemptId: string): Promise<AttemptDto> {
  const res = await api.post<AttemptDto>(`/attempts/${attemptId}/submit`);
  return res.data;
}

export async function listScheduledTests(): Promise<ScheduledTestDto[]> {
  const res = await api.get<ScheduledTestDto[]>('/student/tests');
  return res.data;
}

export async function getStudentDashboard(): Promise<StudentDashboardDto> {
  const res = await api.get<StudentDashboardDto>('/student/dashboard');
  return res.data;
}

export async function getAttemptReview(attemptId: string): Promise<AttemptReviewDto> {
  const res = await api.get<AttemptReviewDto>(`/attempts/${attemptId}/review`);
  return res.data;
}

export async function recordIntegrityEvents(
  attemptId: string,
  events: IntegrityEvent[],
): Promise<void> {
  await api.post(`/attempts/${attemptId}/integrity-events`, { sentAt: Date.now(), events });
}

/** The server's machine-readable reason for an error (e.g. 'ATTEMPT_CLOSED'), if any. */
export function apiErrorCode(err: unknown): string | null {
  const code = (err as { response?: { data?: { code?: unknown } } } | null)?.response?.data?.code;
  return typeof code === 'string' ? code : null;
}

/** Extra data the server attached to an error (e.g. { availableAt }). */
export function apiErrorDetails(err: unknown): Record<string, unknown> | null {
  const d = (err as { response?: { data?: { details?: unknown } } } | null)?.response?.data?.details;
  return d && typeof d === 'object' ? (d as Record<string, unknown>) : null;
}
