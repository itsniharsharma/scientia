import { useState, useEffect, useRef, type ReactNode } from 'react';
import { Link, NavLink as RouterNavLink, useLocation, useNavigate } from 'react-router-dom';
import { Container } from '../components/Container';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { Logo } from '../components/ui/Logo';
import { Icon } from '../components/ui/Icon';
import { ROUTES } from '../routes';
import { useAuthStore } from '../store/auth.store';
import { logout } from '../lib/auth.api';
import { toggleHelpdesk } from '../components/helpdesk/toggle';

const PUBLIC_LINKS = [
  { to: ROUTES.INSTITUTES, label: 'Institutes' },
  { to: ROUTES.ABOUT, label: 'About' },
  { to: ROUTES.CONTACT, label: 'Contact' },
];

function useClickOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);
  return ref;
}

function Menu({ label, children, align = 'right' }: { label: ReactNode; children: (close: () => void) => ReactNode; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const ref = useClickOutside(open, close);
  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="btn btn-ghost px-3"
      >
        {label}
        <Icon name="chevronDown" size={15} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div
          className={`absolute top-[calc(100%+6px)] z-50 w-64 overflow-hidden rounded-xl border border-ink-100 bg-white p-1.5 shadow-pop dark:border-ink-800 dark:bg-ink-900 ${align === 'right' ? 'right-0' : 'left-0'}`}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}

function MenuLink({ to, title, body, icon, onClick }: { to: string; title: string; body?: string; icon: Parameters<typeof Icon>[0]['name']; onClick: () => void }) {
  return (
    <Link
      to={to}
      onClick={onClick}
      className="flex items-start gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-ink-50 dark:hover:bg-ink-800"
    >
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-400">
        <Icon name={icon} size={16} />
      </span>
      <span>
        <span className="block text-sm font-semibold text-ink-900 dark:text-white">{title}</span>
        {body && <span className="block text-xs text-ink-500 dark:text-ink-400">{body}</span>}
      </span>
    </Link>
  );
}

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, user, clearAuth } = useAuthStore();
  const role = user?.role ?? null;
  const username = user?.username ?? '';
  const home = role === 'TEACHER' ? ROUTES.TEACHER_TESTS : ROUTES.STUDENT_DASHBOARD;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => setMenuOpen(false), [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    document.addEventListener('keydown', onKey);
    // The menu fills the screen on phones: keep the page behind it still.
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [menuOpen]);

  const handleLogout = async () => {
    try { await logout(); } catch { /* cookie cleared server-side; ignore network errors */ }
    clearAuth();
    navigate(ROUTES.HOME);
  };

  return (
    <header
      className={[
        'fixed top-0 z-50 w-full border-b bg-white/95 backdrop-blur transition-colors dark:bg-ink-950/95',
        scrolled || menuOpen ? 'border-ink-100 dark:border-ink-800' : 'border-transparent',
      ].join(' ')}
    >
      <Container>
        <nav className="flex h-16 items-center gap-8">
          <Link to={ROUTES.HOME} aria-label="Schoolhunt home">
            <Logo />
          </Link>

          <div className="hidden items-center gap-1 md:flex">
            {PUBLIC_LINKS.map((l) => (
              <RouterNavLink
                key={l.to}
                to={l.to}
                className={({ isActive }) =>
                  [
                    'rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    isActive
                      ? 'text-ink-900 dark:text-white'
                      : 'text-ink-500 hover:text-ink-900 dark:text-ink-400 dark:hover:text-white',
                  ].join(' ')
                }
              >
                {l.label}
              </RouterNavLink>
            ))}
          </div>

          <div className="ml-auto hidden items-center gap-2 md:flex">
            <ThemeToggleButton />
            {!isAuthenticated ? (
              <>
                <Menu label="Log in">
                  {(close) => (
                    <>
                      <MenuLink to={ROUTES.STUDENT_LOGIN} icon="book" title="Student" body="Take tests and see your results" onClick={close} />
                      <MenuLink to={ROUTES.TEACHER_LOGIN} icon="clipboard" title="Teacher" body="Create tests and manage batches" onClick={close} />
                    </>
                  )}
                </Menu>
                <Link to={ROUTES.SIGNUP} className="btn btn-primary">
                  Get started
                </Link>
              </>
            ) : (
              <>
                <Link to={home} className="btn btn-secondary">
                  {role === 'TEACHER' ? 'My tests' : 'Dashboard'}
                </Link>
                <Menu
                  label={
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ink-900 text-xs font-bold text-white dark:bg-white dark:text-ink-900">
                      {username.charAt(0).toUpperCase()}
                    </span>
                  }
                >
                  {(close) => (
                    <>
                      <div className="border-b border-ink-100 px-3 pb-2.5 pt-1.5 dark:border-ink-800">
                        <p className="truncate text-sm font-semibold text-ink-900 dark:text-white">{username}</p>
                        <p className="text-xs text-ink-500 dark:text-ink-400">{role === 'TEACHER' ? 'Teacher' : 'Student'}</p>
                      </div>
                      <button
                        onClick={() => { close(); void handleLogout(); }}
                        className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                      >
                        <Icon name="logout" size={16} /> Sign out
                      </button>
                    </>
                  )}
                </Menu>
              </>
            )}
          </div>

          <div className="ml-auto flex items-center gap-1 md:hidden">
            {!isAuthenticated ? (
              <Link to={ROUTES.STUDENT_LOGIN} className="rounded-lg px-3 py-2 text-[15px] font-semibold text-ink-800 dark:text-ink-100">
                Log in
              </Link>
            ) : (
              <Link to={home} className="rounded-lg px-3 py-2 text-[15px] font-semibold text-ink-800 dark:text-ink-100">
                {role === 'TEACHER' ? 'My tests' : 'Dashboard'}
              </Link>
            )}
            <button
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
              className="flex h-11 w-11 items-center justify-center rounded-lg text-ink-700 hover:bg-ink-100 dark:text-ink-200 dark:hover:bg-ink-800"
            >
              <Icon name={menuOpen ? 'x' : 'menu'} size={20} />
            </button>
          </div>
        </nav>
      </Container>

      {menuOpen && (
        <div className="h-[calc(100dvh-4rem)] overflow-y-auto border-t border-ink-100 bg-white md:hidden dark:border-ink-800 dark:bg-ink-950">
          <Container>
            <div className="flex flex-col py-3">
              {PUBLIC_LINKS.map((l) => (
                <Link key={l.to} to={l.to} className="flex items-center justify-between border-b border-ink-100 py-3.5 text-[15px] font-semibold text-ink-900 dark:border-ink-800 dark:text-white">
                  {l.label}
                  <Icon name="chevronRight" size={16} className="text-ink-400" />
                </Link>
              ))}
              <button
                type="button"
                data-helpdesk-toggle
                onClick={() => {
                  setMenuOpen(false);
                  toggleHelpdesk();
                }}
                className="flex items-center justify-between border-b border-ink-100 py-3.5 text-left text-[15px] font-semibold text-ink-900 dark:border-ink-800 dark:text-white"
              >
                Help
                <Icon name="chevronRight" size={16} className="text-ink-400" />
              </button>
              <div className="flex items-center justify-between border-b border-ink-100 py-2 dark:border-ink-800">
                <span className="text-[15px] font-semibold text-ink-900 dark:text-white">Appearance</span>
                <ThemeToggleButton />
              </div>
              <div className="flex flex-col gap-2.5 pb-3 pt-6">
                {!isAuthenticated ? (
                  <>
                    <Link to={ROUTES.SIGNUP} className="btn btn-primary btn-lg">Get started</Link>
                    <div className="grid grid-cols-2 gap-2.5">
                      <Link to={ROUTES.STUDENT_LOGIN} className="btn btn-secondary">Student login</Link>
                      <Link to={ROUTES.TEACHER_LOGIN} className="btn btn-secondary">Teacher login</Link>
                    </div>
                  </>
                ) : (
                  <>
                    <Link to={home} className="btn btn-primary btn-lg">
                      {role === 'TEACHER' ? 'Go to my tests' : 'Go to dashboard'}
                    </Link>
                    <button onClick={() => void handleLogout()} className="btn btn-secondary">
                      Sign out {username && <span className="font-normal text-ink-500">({username})</span>}
                    </button>
                  </>
                )}
              </div>
            </div>
          </Container>
        </div>
      )}
    </header>
  );
}
