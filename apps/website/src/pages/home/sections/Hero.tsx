import { Link } from 'react-router-dom';
import { Container } from '../../../components/Container';
import { Icon } from '../../../components/ui/Icon';
import { ROUTES } from '../../../routes';
import { ExamMock, PhoneMock } from './ProductMocks';
import { Note, Underline } from './Hand';

/** Phones and tablets: one message, one action pair, one product shot. */
function CompactHero() {
  return (
    <section className="relative overflow-hidden bg-white lg:hidden dark:bg-ink-950">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-[radial-gradient(70%_55%_at_50%_0%,rgba(8,117,80,0.11),transparent_72%)] dark:bg-[radial-gradient(70%_55%_at_50%_0%,rgba(16,185,129,0.14),transparent_72%)]"
      />
      <Container className="relative">
        <div className="mx-auto max-w-md pt-10 text-center sm:pt-16">
          <p className="inline-flex items-center gap-2 rounded-full border border-ink-200/80 bg-white/80 px-3 py-1 text-[12px] font-semibold text-ink-600 shadow-sm backdrop-blur dark:border-ink-700 dark:bg-ink-900/70 dark:text-ink-300">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            For schools and coaching institutes
          </p>

          <h1 className="mt-6 font-display text-[44px] font-extrabold leading-[1.02] tracking-[-0.04em] text-ink-950 sm:text-[56px] dark:text-white">
            Test at ten.
            <br />
            <Underline>Ranks by eleven.</Underline>
          </h1>

          <p className="mx-auto mt-6 max-w-[330px] text-[16px] leading-relaxed text-ink-600 dark:text-ink-300">
            You set the paper. Schoolhunt times it, marks it and ranks every student the moment it ends.
          </p>

          <div className="mt-8 grid gap-3">
            <Link to={ROUTES.SIGNUP} className="btn btn-primary h-12 text-[15px]">
              Register your institute
              <Icon name="arrowRight" size={17} />
            </Link>
            <Link to={ROUTES.STUDENT_LOGIN} className="btn btn-secondary h-12 text-[15px]">
              I’m a student
            </Link>
          </div>
        </div>

        {/* Product shot: the exam on a phone, rising out of a dark stage. */}
        <div className="relative mx-auto mt-12 max-w-md">
          <div className="relative h-[400px] overflow-hidden rounded-[28px] bg-ink-950 ring-1 ring-ink-900/5 dark:ring-white/10">
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_100%,rgba(16,185,129,0.35),transparent_70%)]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 opacity-[0.07] [background-image:linear-gradient(white_1px,transparent_1px),linear-gradient(90deg,white_1px,transparent_1px)] [background-size:28px_28px]"
            />
            <div className="absolute inset-x-0 top-9 origin-top scale-[1.02]">
              <PhoneMock />
            </div>
            <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-ink-950 to-transparent" />
          </div>

          <div className="absolute -left-1 bottom-32 flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-[12px] font-semibold text-ink-800 shadow-pop dark:bg-ink-800 dark:text-ink-100">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-white">
              <Icon name="check" size={12} strokeWidth={3} />
            </span>
            Saved, even offline
          </div>
          <div className="absolute -bottom-5 -right-1 rounded-xl bg-white px-3 py-2 text-left shadow-pop dark:bg-ink-800">
            <p className="text-[11px] font-medium text-ink-500 dark:text-ink-400">Ranked at 11:00</p>
            <p className="font-display text-[15px] font-bold text-ink-900 dark:text-white">#1 · 648 marks</p>
          </div>
        </div>
      </Container>
      <div className="h-14" />
    </section>
  );
}

/** Laptops and up. */
function WideHero() {
  return (
    <section className="hidden border-b border-ink-100 bg-white lg:block dark:border-ink-800 dark:bg-ink-950">
      <Container>
        <div className="grid grid-cols-[1fr_1.1fr] items-center gap-16 py-28">
          <div className="min-w-0">
            <h1 className="font-display text-[68px] font-extrabold leading-[1.02] tracking-[-0.035em] text-ink-950 dark:text-white">
              Test at ten.
              <br />
              <Underline>Ranks by eleven.</Underline>
            </h1>
            <p className="mt-7 max-w-md text-lg leading-relaxed text-ink-600 dark:text-ink-300">
              Online exams for schools and coaching institutes. You set the paper; we time it, mark it and rank every
              student the moment it ends.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-4">
              <Link to={ROUTES.SIGNUP} className="btn btn-primary btn-lg">
                Register your institute
                <Icon name="arrowRight" size={17} />
              </Link>
              <Link
                to={ROUTES.STUDENT_LOGIN}
                className="text-[15px] font-semibold text-ink-700 underline decoration-ink-300 underline-offset-4 hover:text-ink-950 hover:decoration-ink-900 dark:text-ink-200 dark:decoration-ink-600 dark:hover:text-white"
              >
                I’m a student
              </Link>
            </div>
          </div>

          <div className="relative min-w-0">
            <div className="rotate-[0.6deg]">
              <ExamMock />
            </div>
            <Note arrow="down" className="absolute -top-14 right-6">
              saved, even offline
            </Note>
          </div>
        </div>
      </Container>
    </section>
  );
}

export function Hero() {
  return (
    <>
      <CompactHero />
      <WideHero />
    </>
  );
}
