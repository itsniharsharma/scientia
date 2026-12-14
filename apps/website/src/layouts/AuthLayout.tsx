import { Outlet, Link } from 'react-router-dom';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { Logo } from '../components/ui/Logo';
import { Icon } from '../components/ui/Icon';
import { ROUTES } from '../routes';

const POINTS = [
  'Timed tests in the JEE and NEET pattern',
  'Answers saved as you go, even offline',
  'Scores, rankings and a full review after every test',
  'One account for every institute you study with',
];

export function AuthLayout() {
  return (
    <div className="flex min-h-full bg-white dark:bg-ink-950">
      {/* Brand panel */}
      <aside className="relative hidden w-[44%] max-w-[620px] flex-col justify-between overflow-hidden bg-ink-950 p-12 text-white lg:flex xl:p-16">
        <div aria-hidden="true" className="absolute -right-40 top-1/3 h-[520px] w-[520px] rounded-full bg-brand-600/20 blur-[120px]" />
        <Link to={ROUTES.HOME} className="relative" aria-label="Schoolhunt home">
          <Logo inverted />
        </Link>
        <div className="relative">
          <h2 className="max-w-md font-display text-[40px] font-extrabold leading-[1.08] tracking-[-0.03em]">
            Every test, every result, one place
          </h2>
          <ul className="mt-10 space-y-4">
            {POINTS.map((p) => (
              <li key={p} className="flex items-start gap-3 text-[15px] text-ink-200">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-600/20 text-brand-300">
                  <Icon name="check" size={12} strokeWidth={3} />
                </span>
                {p}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-[13px] text-ink-500">
          Trouble signing in? Ask your institute — they can help you get back in.
        </p>
      </aside>

      {/* Form */}
      <div className="flex min-h-full flex-1 flex-col">
        <div className="flex h-16 items-center justify-between px-5 sm:px-8">
          <Link to={ROUTES.HOME} className="lg:invisible" aria-label="Schoolhunt home">
            <Logo />
          </Link>
          <ThemeToggleButton />
        </div>
        <main className="flex flex-1 items-start justify-center px-5 pb-16 pt-6 sm:items-center sm:px-8 sm:pt-0">
          <div className="w-full max-w-[440px]">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
