import { Link } from 'react-router-dom';
import { Container } from '../../../components/Container';
import { ROUTES } from '../../../routes';
import { BRAND } from '../../../config/brand';

// Product facts only — no user counts or results we can't stand behind.
const stats = [
  { value: '1,600+', label: 'Curated Questions' },
  { value: 'JEE · NEET', label: 'Exam-Style Tests' },
  { value: 'Instant', label: 'Scores & Rankings' },
  { value: 'Any Size', label: 'Schools to Tuition Centres' },
];

export function Hero() {
  return (
    <section className="relative overflow-hidden bg-white py-16 sm:py-24 lg:py-36 dark:bg-slate-900">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 80% 60% at 50% -10%, rgba(29, 78, 216, 0.07) 0%, transparent 70%)',
        }}
      />

      <Container>
        <div className="mx-auto max-w-3xl text-center">
          <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-4 py-1.5 dark:border-brand-800 dark:bg-brand-950/40">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-600 dark:bg-brand-400" />
            <span className="text-xs font-semibold uppercase tracking-wide sm:tracking-widest text-brand-700 dark:text-brand-400">
              One platform for every institute
            </span>
          </div>

          <h1 className="text-3xl font-bold leading-[1.1] tracking-tight text-slate-900 sm:text-5xl lg:text-[4.5rem] dark:text-white">
            Run your institute.{' '}
            <span className="text-brand-700 dark:text-brand-400">Conduct every exam.</span>
            <br className="hidden sm:block" />
            {' '}Track every student.
          </h1>

          <p className="mx-auto mt-8 max-w-2xl text-lg leading-relaxed text-slate-600 dark:text-slate-300">
            {BRAND.name} gives schools, coaching institutes and tuition centres their own space to
            onboard teachers and students, organise batches, and conduct online tests with
            results the moment the exam ends.
          </p>

          <div className="mt-10 flex flex-col items-center gap-4 sm:flex-row sm:justify-center">
            <Link
              to={ROUTES.SIGNUP}
              className="inline-flex items-center gap-2 rounded-xl bg-brand-700 px-8 py-4 text-base font-semibold text-white shadow-sm transition-colors hover:bg-brand-800 dark:bg-brand-600 dark:hover:bg-brand-700"
            >
              Register your institute
              <ArrowRightIcon />
            </Link>
            <Link
              to={ROUTES.ABOUT}
              className="inline-flex items-center rounded-xl border border-slate-200 bg-white px-8 py-4 text-base font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Learn More
            </Link>
          </div>
        </div>

        <div className="mt-20 border-t border-slate-100 pt-12 dark:border-slate-800">
          <dl className="grid grid-cols-2 gap-8 sm:grid-cols-4">
            {stats.map((stat) => (
              <div key={stat.label} className="text-center">
                <dt className="text-3xl font-bold tracking-tight text-slate-900 lg:text-4xl dark:text-white">
                  {stat.value}
                </dt>
                <dd className="mt-1.5 text-sm font-medium text-slate-500 dark:text-slate-400">{stat.label}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Container>
    </section>
  );
}

function ArrowRightIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path
        d="M3 8H13M13 8L9 4M13 8L9 12"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
