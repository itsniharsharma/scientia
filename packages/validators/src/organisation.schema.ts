import { z } from 'zod';
import { emailSchema, phoneSchema } from './auth.schema';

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

// A teacher correcting a student's record in School management. The username
// (the login ID) and the password are not editable here. A blank email clears it.
export const updateOrganisationStudentSchema = z.object({
  fullName: z
    .string({ required_error: 'Name is required' })
    .trim()
    .min(1, 'Name is required')
    .max(100, 'Name must be 100 characters or less'),
  phone: phoneSchema,
  email: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), emailSchema.nullable()),
});

export type UpdateOrganisationStudentInput = z.infer<typeof updateOrganisationStudentSchema>;
