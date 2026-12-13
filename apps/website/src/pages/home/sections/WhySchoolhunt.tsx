import { Section } from '../../../components/Section';
import { Container } from '../../../components/Container';
import { Card } from '../../../components/Card';
import { BRAND } from '../../../config/brand';

const pillars = [
  {
    title: 'Your Own Institute Space',
    description:
      'Every institute gets its own teachers, students, batches, tests and results — kept separate from every other institute on the platform.',
    icon: (
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="10" />
        <path d="M12 8v4m0 4h.01" />
      </svg>
    ),
  },
  {
    title: 'Teacher IDs in Your Name',
    description:
      'Teachers join by picking your institute and get a login that carries its name, like priya_rao@mts — so everyone knows where they belong.',
    icon: (
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 6h16M4 10h12M4 14h10M4 18h6" />
      </svg>
    ),
  },
  {
    title: 'Batches That Match Your Classes',
    description:
      'Group students the way you already teach them — by class, course or timing — and send each batch its own tests and schedule.',
    icon: (
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M9 12h6M12 9v6" />
      </svg>
    ),
  },
  {
    title: 'Results Without the Paperwork',
    description:
      'No answer sheets to check or marks to total. Tests are scored automatically and every student sees their result and review right away.',
    icon: (
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 3v18h18" />
        <path d="M7 14l4-4 4 4 4-6" />
      </svg>
    ),
  },
];

export function WhySchoolhunt() {
  return (
    <Section muted>
      <Container>
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold tracking-tight text-slate-900 lg:text-4xl dark:text-white">
            Why institutes choose {BRAND.name}
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-slate-600 dark:text-slate-300">
            Everything a school or coaching centre does around exams, without the spreadsheets,
            printouts and manual checking.
          </p>
        </div>

        <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {pillars.map((pillar) => (
            <Card key={pillar.title} hover className="flex flex-col">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-400">
                {pillar.icon}
              </div>
              <h3 className="mt-5 text-base font-semibold text-slate-900 dark:text-white">{pillar.title}</h3>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {pillar.description}
              </p>
            </Card>
          ))}
        </div>
      </Container>
    </Section>
  );
}
