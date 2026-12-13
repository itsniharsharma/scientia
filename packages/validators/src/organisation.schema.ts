import { z } from 'zod';

export const registerOrganisationSchema = z.object({
  name: z
    .string({ required_error: 'School name is required' })
    .trim()
    .min(2, 'School name must be at least 2 characters')
    .max(100, 'School name must be 100 characters or less')
    // Its letters/digits become the school's slug (teacher IDs end in @slug).
    .refine((n) => /[a-zA-Z0-9]/.test(n), 'School name must contain letters or numbers'),
});

export type RegisterOrganisationInput = z.infer<typeof registerOrganisationSchema>;

export const assignStudentToOrganisationSchema = z.object({
  username: z
    .string({ required_error: 'Username is required' })
    .trim()
    .min(1, 'Username is required'),
});

export type AssignStudentToOrganisationInput = z.infer<typeof assignStudentToOrganisationSchema>;
