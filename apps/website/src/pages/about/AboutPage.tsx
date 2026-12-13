import { Link } from 'react-router-dom';
import { Container } from '../../components/Container';
import { Section } from '../../components/Section';
import { Card } from '../../components/Card';
import { ROUTES } from '../../routes';
import { BRAND } from '../../config/brand';

const values = [
  {
    title: 'Institutes First',
    description:
      "Each institute's teachers, students and results belong to that institute alone. We build the platform; you run your institute your way.",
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
        <path d="M12 14l9-5-9-5-9 5 9 5z" />
        <path d="M12 14l6.16-3.422a12.083 12.083 0 01.665 6.479A11.952 11.952 0 0012 20.055a11.952 11.952 0 00-6.824-2.998 12.078 12.078 0 01.665-6.479L12 14z" />
      </svg>
    ),
  },
  {
    title: 'Fair Exams',
    description:
      'Balanced question papers, a real exam timer and integrity tracking, so every student is tested on equal terms and every score can be trusted.',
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
        <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 00-3-3.87" />
        <path d="M16 3.13a4 4 0 010 7.75" />
      </svg>
    ),
  },
  {
    title: 'Simple to Run',
    description:
      `No IT team, installation or training needed. If you can use a phone, you can conduct an online exam on ${BRAND.name}.`,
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

export function AboutPage() {
  return (
    <>
      {/* Page hero */}
      <section className="bg-slate-50 py-12 sm:py-20 lg:py-28 dark:bg-slate-800/40">
        <Container narrow>
          <div className="text-center">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-5xl dark:text-white">
              About {BRAND.name}
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-slate-600 dark:text-slate-300">
              We believe every institute — from a large school to a one-room tuition centre —
              deserves the same quality of exam tools as the biggest coaching chains.
            </p>
          </div>
        </Container>
      </section>

      {/* Mission */}
      <Section>
        <Container narrow>
          <div className="grid gap-12 lg:grid-cols-2 lg:gap-16">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 lg:text-3xl dark:text-white">
                Our Mission
              </h2>
              <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-slate-300">
                Most schools and coaching centres still run tests on paper: printing question
                papers, checking answer sheets by hand and totalling marks in a register. It takes
                days, and students get their results long after it could have helped them.
              </p>
              <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-slate-300">
                {BRAND.name} changes that. Any institute can register, bring its teachers and
                students on board, and conduct online exams that are scored the moment they end —
                while keeping its own data completely separate from every other institute.
              </p>
            </div>
            <div className="flex flex-col gap-4">
              {[
                { label: 'Built for', value: 'Schools & Coaching' },
                { label: 'Exam patterns', value: 'JEE · NEET' },
                { label: 'Questions in bank', value: '1,600+' },
                { label: 'Results', value: 'Instant' },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-5 py-4 dark:border-slate-700 dark:bg-slate-800/60"
                >
                  <span className="text-sm font-medium text-slate-600 dark:text-slate-300">{item.label}</span>
                  <span className="text-lg font-bold text-slate-900 dark:text-white">{item.value}</span>
                </div>
              ))}
            </div>
          </div>
        </Container>
      </Section>

      {/* Values */}
      <Section muted>
        <Container>
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight text-slate-900 lg:text-4xl dark:text-white">
              What we stand for
            </h2>
            <p className="mt-4 text-lg leading-relaxed text-slate-600 dark:text-slate-300">
              Three principles that guide every decision we make.
            </p>
          </div>
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {values.map((v) => (
              <Card key={v.title} hover className="flex flex-col">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-400">
                  {v.icon}
                </div>
                <h3 className="mt-5 text-base font-semibold text-slate-900 dark:text-white">{v.title}</h3>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {v.description}
                </p>
              </Card>
            ))}
          </div>
        </Container>
      </Section>

      {/* CTA */}
      <Section>
        <Container narrow>
          <div className="rounded-2xl bg-brand-700 px-8 py-12 text-center">
            <h2 className="text-2xl font-bold text-white lg:text-3xl">
              Ready to bring your institute online?
            </h2>
            <p className="mx-auto mt-3 max-w-md text-brand-200">
              Register your institute and conduct your first online test today.
            </p>
            <div className="mt-8 flex flex-col items-center gap-4 sm:flex-row sm:justify-center">
              <Link
                to={ROUTES.SIGNUP}
                className="inline-flex rounded-xl bg-white px-7 py-3.5 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-50"
              >
                Register your institute
              </Link>
              <Link
                to={ROUTES.CONTACT}
                className="inline-flex rounded-xl border border-brand-500 px-7 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-brand-800"
              >
                Contact Us
              </Link>
            </div>
          </div>
        </Container>
      </Section>
    </>
  );
}
