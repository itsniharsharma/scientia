import { z } from 'zod';

// Turning an uploaded paper into a test: everything except the questions,
// which come from the paper as-is.
export const createTestFromPaperSchema = z.object({
  name: z
    .string({ required_error: 'Test name is required' })
    .trim()
    .min(1, 'Test name is required')
    .max(100, 'Test name must be 100 characters or less'),

  durationMinutes: z
    .coerce
    .number({ required_error: 'Duration is required' })
    .int()
    .min(5, 'Minimum duration is 5 minutes')
    .max(480, 'Maximum duration is 480 minutes'),

  scheduledAt: z
    .string({ required_error: 'Schedule date is required' })
    .datetime({ message: 'Invalid date format' }),

  batchId: z.string().cuid('Invalid batch ID').optional(),
});

export type CreateTestFromPaperInput = z.infer<typeof createTestFromPaperSchema>;
