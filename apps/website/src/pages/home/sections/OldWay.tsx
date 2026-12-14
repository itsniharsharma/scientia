// The paper routine, crossed out: what an institute stops doing.
import { Container } from '../../../components/Container';
import { Underline } from './Hand';

const CHORES = [
  'Print 120 question papers',
  'Collect the answer sheets',
  'Check them one by one',
  'Total the marks in a register',
  'Announce results next week',
];

export function OldWay() {
  return (
    <section className="bg-[#FBFAF7] py-20 sm:py-28 dark:bg-ink-900/40">
      <Container>
        <div className="grid gap-12 lg:grid-cols-2 lg:gap-20">
          <div>
            <h2 className="font-display text-[34px] font-extrabold leading-[1.08] tracking-tight text-ink-950 sm:text-[44px] dark:text-white">
              A paper test costs you a week.
            </h2>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-ink-600 dark:text-ink-300">
              With Schoolhunt, the last student submits and the{' '}
              <Underline className="text-brand-400">ranks are ready</Underline>.
            </p>
          </div>

          <ul className="self-center">
            {CHORES.map((c, i) => (
              <li
                key={c}
                className="flex items-baseline gap-5 border-b border-dashed border-ink-200 py-4 last:border-0 dark:border-ink-700"
              >
                <span className="font-hand text-2xl text-ink-400">{i + 1}.</span>
                <span className="text-xl text-ink-500 line-through decoration-saffron-500 decoration-2 sm:text-[22px] dark:text-ink-400">
                  {c}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </Container>
    </section>
  );
}
