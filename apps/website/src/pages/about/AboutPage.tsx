import { Link } from 'react-router-dom';
import { Container } from '../../components/Container';
import { ROUTES } from '../../routes';
import { BRAND } from '../../config/brand';
import { Icon } from '../../components/ui/Icon';

const principles = [
  {
    title: 'Your institute, your data',
    body: `Each institute’s teachers, students and results belong to that institute alone. ${BRAND.name} runs the platform; you run your institute your way.`,
  },
  {
    title: 'Fair exams',
    body: 'A real exam timer, answers saved as students go, and a record of anyone who leaves the exam screen, so every student is tested on equal terms and every score can be trusted.',
  },
  {
    title: 'Simple to run',
    body: `No IT team, installation or training. If you can use a phone, you can run an online test on ${BRAND.name}.`,
  },
];

const facts = [
  { label: 'Built for', value: 'Schools, coaching institutes and tuition centres' },
  { label: 'Exam patterns', value: 'JEE and NEET style papers' },
  { label: 'Scoring', value: 'The moment a test closes' },
];

export function AboutPage() {
  return (
    <>
      <section className="border-b border-ink-100 dark:border-ink-800">
        <Container>
          <div className="max-w-3xl py-16 sm:py-24">
            <p className="eyebrow text-brand-700 dark:text-brand-400">About {BRAND.name}</p>
            <h1 className="mt-4 font-display text-4xl font-extrabold leading-[1.08] tracking-tight text-ink-950 text-balance sm:text-5xl lg:text-[56px] dark:text-white">
              Good exam tools shouldn’t depend on how big your institute is
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-ink-600 dark:text-ink-300">
              From a large school to a one-room tuition centre, every institute deserves the same quality of testing
              as the biggest coaching chains.
            </p>
          </div>
        </Container>
      </section>

      <section className="py-16 sm:py-24">
        <Container>
          <div className="grid gap-12 lg:grid-cols-[1fr_1.15fr] lg:gap-20">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-ink-950 sm:text-3xl dark:text-white">
                Why we built it
              </h2>
              <dl className="mt-8 divide-y divide-ink-100 border-y border-ink-100 dark:divide-ink-800 dark:border-ink-800">
                {facts.map((f) => (
                  <div key={f.label} className="grid grid-cols-[120px_1fr] gap-4 py-4 text-sm">
                    <dt className="text-ink-500 dark:text-ink-400">{f.label}</dt>
                    <dd className="font-medium text-ink-900 dark:text-white">{f.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="space-y-5 text-[17px] leading-relaxed text-ink-700 dark:text-ink-300">
              <p>
                Most schools and coaching centres still run tests on paper: printing question papers, checking answer
                sheets by hand and totalling marks in a register. It takes days, and students get their results long
                after they could have helped.
              </p>
              <p>
                {BRAND.name} changes that. Any institute can register, bring its teachers and students on board, and run
                online tests that are scored the moment they end, while keeping its data completely separate from every
                other institute.
              </p>
            </div>
          </div>
        </Container>
      </section>

      <section className="border-y border-ink-100 bg-ink-50/60 py-16 sm:py-24 dark:border-ink-800 dark:bg-ink-900/40">
        <Container>
          <h2 className="font-display text-2xl font-bold tracking-tight text-ink-950 sm:text-3xl dark:text-white">
            What we stand for
          </h2>
          <ol className="mt-10 grid gap-10 md:grid-cols-3 md:gap-12">
            {principles.map((p, i) => (
              <li key={p.title} className="border-t-2 border-ink-900 pt-5 dark:border-white">
                <span className="tabular font-display text-sm font-bold text-brand-700 dark:text-brand-400">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <h3 className="mt-2 font-display text-lg font-bold text-ink-950 dark:text-white">{p.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-600 dark:text-ink-300">{p.body}</p>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      <section className="py-16 sm:py-24">
        <Container>
          <div className="flex flex-col gap-8 rounded-2xl bg-ink-950 px-8 py-12 sm:px-12 md:flex-row md:items-center md:justify-between dark:bg-ink-900">
            <div className="max-w-xl">
              <h2 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Bring your institute online
              </h2>
              <p className="mt-3 text-ink-300">Register, add your teachers and run your first online test.</p>
            </div>
            <div className="flex shrink-0 flex-col gap-3 sm:flex-row">
              <Link to={ROUTES.SIGNUP} className="btn btn-lg bg-white text-ink-950 hover:bg-ink-100">
                Register your institute <Icon name="arrowRight" size={18} />
              </Link>
              <Link to={ROUTES.CONTACT} className="btn btn-lg border border-ink-700 text-white hover:bg-ink-800">
                Contact us
              </Link>
            </div>
          </div>
        </Container>
      </section>
    </>
  );
}
