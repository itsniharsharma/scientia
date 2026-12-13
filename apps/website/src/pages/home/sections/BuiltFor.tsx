import { Section } from '../../../components/Section';
import { Container } from '../../../components/Container';
import { Card } from '../../../components/Card';
import { BRAND } from '../../../config/brand';

// Who the platform is for. Replaces the old student testimonials, which
// described one coaching institute's results rather than the platform's.
const audiences = [
  {
    title: 'Schools',
    description:
      'Run unit tests, pre-boards and practice exams for every section, and keep each class in its own batch.',
    icon: <path d="M3 21h18M5 21V7l7-4 7 4v14M9 9h1m-1 4h1m4-4h1m-1 4h1m-5 8v-4h2v4" />,
  },
  {
    title: 'Coaching Institutes',
    description:
      'Conduct JEE and NEET style test series across batches, with rankings and integrity reports after every paper.',
    icon: <path d="M12 3L2 8l10 5 10-5-10-5zM6 10.5V16c0 1.5 2.7 3 6 3s6-1.5 6-3v-5.5" />,
  },
  {
    title: 'Tuition Centres',
    description:
      'Even with a single teacher and a few batches, give your students proper online tests and instant results.',
    icon: <path d="M17 20h5v-2a3 3 0 00-5.4-1.8M9 20H2v-2a3 3 0 015.4-1.8M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0zm9 10H8v-1a4 4 0 018 0v1z" />,
  },
];

export function BuiltFor() {
  return (
    <Section>
      <Container>
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold tracking-tight text-slate-900 lg:text-4xl dark:text-white">
            Built for every kind of institute
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-slate-600 dark:text-slate-300">
            Large or small, each institute on {BRAND.name} works independently — its own people,
            its own batches, its own results.
          </p>
        </div>

        <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {audiences.map((a) => (
            <Card key={a.title} hover className="flex flex-col">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-400">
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
                  {a.icon}
                </svg>
              </div>
              <h3 className="mt-5 text-base font-semibold text-slate-900 dark:text-white">{a.title}</h3>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {a.description}
              </p>
            </Card>
          ))}
        </div>
      </Container>
    </Section>
  );
}
