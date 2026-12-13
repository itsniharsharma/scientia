import { Fragment } from 'react';
import { Section } from '../../../components/Section';
import { Container } from '../../../components/Container';

const steps = [
  {
    number: '01',
    title: 'Register',
    description: 'Register your institute — it takes under a minute',
  },
  {
    number: '02',
    title: 'Teachers',
    description: 'Teachers join your institute and get their own login',
  },
  {
    number: '03',
    title: 'Students',
    description: 'Add your students to the institute by username',
  },
  {
    number: '04',
    title: 'Batches',
    description: 'Group students into batches that match your classes',
  },
  {
    number: '05',
    title: 'Exams',
    description: 'Create or upload a test and schedule it for a batch',
  },
  {
    number: '06',
    title: 'Results',
    description: 'Scores and rankings appear the moment it ends',
  },
];

export function HowItWorks() {
  return (
    <Section>
      <Container>
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold tracking-tight text-slate-900 lg:text-4xl dark:text-white">
            How it works
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-slate-600 dark:text-slate-300">
            From registering your institute to publishing results, in six steps.
          </p>
        </div>

        {/* Desktop: horizontal flow */}
        <div className="relative mt-16 hidden lg:flex lg:items-start">
          {steps.map((step, i) => (
            <Fragment key={step.number}>
              <div className="flex flex-1 flex-col items-center text-center">
                <div
                  className={[
                    'flex h-14 w-14 items-center justify-center rounded-full text-sm font-bold',
                    i === 0
                      ? 'bg-brand-700 text-white dark:bg-brand-600'
                      : 'border-2 border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400',
                  ].join(' ')}
                >
                  {step.number}
                </div>
                <h3 className="mt-4 text-sm font-semibold text-slate-900 dark:text-white">{step.title}</h3>
                <p className="mt-1.5 max-w-[120px] text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {step.description}
                </p>
              </div>
              {i < steps.length - 1 && (
                <div className="mt-7 h-px flex-none w-8 bg-slate-200 dark:bg-slate-700" />
              )}
            </Fragment>
          ))}
        </div>

        {/* Mobile/tablet: 2-column list */}
        <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:hidden">
          {steps.map((step) => (
            <div key={step.number} className="flex items-start gap-4">
              <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full border-2 border-brand-200 bg-brand-50 text-sm font-bold text-brand-700 dark:border-brand-800 dark:bg-brand-950/40 dark:text-brand-400">
                {step.number}
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{step.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                  {step.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </Container>
    </Section>
  );
}
