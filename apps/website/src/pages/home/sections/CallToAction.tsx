import { Link } from 'react-router-dom';
import { Container } from '../../../components/Container';
import { Icon } from '../../../components/ui/Icon';
import { ROUTES } from '../../../routes';
import { Underline } from './Hand';

export function CallToAction() {
  return (
    <section className="bg-[#FBFAF7] py-14 sm:py-28 dark:bg-ink-900/40">
      <Container>
        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <h2 className="max-w-2xl font-display text-[32px] font-extrabold leading-[1.08] tracking-tight text-ink-950 sm:text-[48px] dark:text-white">
            Run your <Underline>next test</Underline> here.
          </h2>
          <div className="flex flex-col items-stretch gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6">
            <Link to={ROUTES.SIGNUP} className="btn btn-primary btn-lg">
              Register your institute
              <Icon name="arrowRight" size={17} />
            </Link>
            <Link
              to={ROUTES.CONTACT}
              className="self-center text-[15px] font-semibold text-ink-700 underline decoration-ink-300 underline-offset-4 hover:text-ink-950 dark:text-ink-200 dark:decoration-ink-600"
            >
              Talk to us
            </Link>
          </div>
        </div>
      </Container>
    </section>
  );
}
