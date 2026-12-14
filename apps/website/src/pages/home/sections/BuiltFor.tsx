import { Link } from 'react-router-dom';
import { Container } from '../../../components/Container';
import { Icon } from '../../../components/ui/Icon';
import { ROUTES } from '../../../routes';
import { PhoneMock } from './ProductMocks';

export function BuiltFor() {
  return (
    <section className="overflow-hidden bg-ink-950 py-14 text-white sm:py-28">
      <Container>
        <div className="grid items-center gap-10 sm:gap-14 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <h2 className="font-display text-[30px] font-extrabold leading-[1.08] tracking-tight sm:text-[44px]">
              For students, it feels like the real exam.
            </h2>
            <p className="mt-4 max-w-md text-[17px] sm:mt-5 sm:text-lg leading-relaxed text-ink-300">
              Question palette, mark for review, a server timer. Built for the phone they already have.
            </p>
            <Link to={ROUTES.SIGNUP} className="btn btn-lg mt-8 w-full bg-white text-ink-950 hover:bg-ink-100 sm:mt-9 sm:w-auto">
              Create a student account
              <Icon name="arrowRight" size={17} />
            </Link>
          </div>
          <div className="hidden lg:block lg:-rotate-[1.5deg]">
            <PhoneMock />
          </div>
        </div>
      </Container>
    </section>
  );
}
