import { z } from 'zod';

const selectedAnswerSchema = z.union([
  z.object({
    type: z.literal('choice'),
    optionIds: z.array(z.string().uuid()),
  }),
  z.object({
    type: z.literal('integer'),
    value: z.number().int().min(-1_000_000_000).max(1_000_000_000).nullable(),
  }),
]);

export const startAttemptSchema = z.object({
  testId: z.string().uuid('Invalid test ID'),
});

export const saveResponsesSchema = z.object({
  responses: z
    .array(
      z.object({
        testQuestionId: z.string().uuid(),
        selectedAnswerJson: selectedAnswerSchema.nullable(),
        markedForReview: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(500),
});

// Teacher grants a student extra time (reopening a finished attempt if needed).
export const extendAttemptSchema = z.object({
  minutes: z.number().int().min(1, 'At least 1 minute').max(600, 'At most 600 minutes'),
});
export type ExtendAttemptInput = z.infer<typeof extendAttemptSchema>;

export type StartAttemptInput = z.infer<typeof startAttemptSchema>;
export type SaveResponsesInput = z.infer<typeof saveResponsesSchema>;

// ─── Exam integrity ───────────────────────────────────────────────────────────

export const integrityEventTypes = [
  'FOCUS_LOST',
  'TAB_HIDDEN',
  'PAGE_EXIT',
  'SCREENSHOT_KEY',
  'RETURNED',
] as const;

// Timestamps are the client's epoch milliseconds. `sentAt` is the client clock
// when the batch was sent; the server uses it to correct for clock skew.
export const recordIntegrityEventsSchema = z.object({
  sentAt: z.number().int().positive(),
  events: z
    .array(
      z.object({
        clientEventId: z.string().uuid(),
        episodeId: z.string().uuid(),
        type: z.enum(integrityEventTypes),
        occurredAt: z.number().int().positive(),
      }),
    )
    .min(1)
    .max(100),
});

export type RecordIntegrityEventsInput = z.infer<typeof recordIntegrityEventsSchema>;
