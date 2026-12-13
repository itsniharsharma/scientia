// Platform identity. Schoolhunt is the platform; Scientia, MTS and the rest
// are institutes on it — never use an institute's name as the brand.
//
// Contact details are optional: anything left null is simply not shown.
// Fill them in once Schoolhunt's real email/phone exist.
export const BRAND = {
  name: 'Schoolhunt',
  tagline: 'Exams for every institute',
  description:
    'One platform for schools, coaching institutes and tuition centres to run batches, conduct online tests and track every student.',
  contact: {
    email: null as string | null,
    phone: null as string | null,
  },
} as const;
