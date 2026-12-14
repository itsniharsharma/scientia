import { Link } from 'react-router-dom';
import { Container } from '../../../components/Container';
import { Icon } from '../../../components/ui/Icon';
import { ROUTES } from '../../../routes';
import { ExamMock } from './ProductMocks';
import { Note, Underline } from './Hand';

export function Hero() {
  return (
    <section className="border-b border-ink-100 bg-white dark:border-ink-800 dark:bg-ink-950">
      <Container>
        <div className="grid items-center gap-14 py-16 sm:py-20 lg:grid-cols-[1fr_1.1fr] lg:gap-16 lg:py-28">
          <div className="min-w-0">
            <h1 className="font-display text-[44px] font-extrabold leading-[1.02] tracking-[-0.035em] text-ink-950 sm:text-[60px] lg:text-[68px] dark:text-white">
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
            <div className="lg:rotate-[0.6deg]">
              <ExamMock />
            </div>
            <Note arrow="down" className="absolute -top-14 right-6 hidden lg:block">
              saved, even offline
            </Note>
          </div>
        </div>
      </Container>
    </section>
  );
}
