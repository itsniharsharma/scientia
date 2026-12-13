import { useState, useEffect, useRef, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Container } from '../components/Container';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { ROUTES } from '../routes';
import { BRAND } from '../config/brand';
import { useAuthStore } from '../store/auth.store';
import { logout } from '../lib/auth.api';

// ─── Login dropdown ───────────────────────────────────────────────────────────

function LoginDropdown() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 focus:outline-none dark:text-slate-200 dark:hover:bg-slate-800"
      >
        Log In
        <svg
          width="14"
          height="14"
          viewBox="0 0 14 14"
          fill="none"
          className={`transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
        >
          <path d="M3 5l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-50 w-44 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-800 dark:shadow-slate-950/40">
          <Link
            to={ROUTES.STUDENT_LOGIN}
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-slate-700 hover:bg-brand-50 hover:text-brand-700 transition-colors dark:text-slate-200 dark:hover:bg-slate-700/60 dark:hover:text-brand-400"
          >
            <StudentLoginIcon />
            Student
          </Link>
          <div className="mx-3 my-1 border-t border-slate-100 dark:border-slate-700" />
          <Link
            to={ROUTES.TEACHER_LOGIN}
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-slate-700 hover:bg-violet-50 hover:text-violet-700 transition-colors dark:text-slate-200 dark:hover:bg-slate-700/60 dark:hover:text-violet-400"
          >
            <TeacherLoginIcon />
            Teacher
          </Link>
        </div>
      )}
    </div>
  );
}

function StudentLoginIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
      <path d="M7.5 2L13 5v1L7.5 9 2 6V5L7.5 2z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M4.5 7v4c0 1.2 1.7 2 3 2s3-.8 3-2V7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function TeacherLoginIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
      <rect x="2" y="2.5" width="9" height="7" rx="1" stroke="currentColor" strokeWidth="1.3" />
      <path d="M5 9.5v3M10 9.5v3M3.5 12.5h8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M4.5 5.5h4M4.5 4h2.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

// ─── Avatar dropdown ──────────────────────────────────────────────────────────

function AvatarDropdown({
  username,
  role,
  onLogout,
}: {
  username: string;
  role: 'TEACHER' | 'STUDENT';
  onLogout: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const initial = username.charAt(0).toUpperCase();

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Open profile menu"
        className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-700 text-sm font-bold text-white hover:bg-brand-800 transition-colors focus:outline-none focus:ring-2 focus:ring-brand-700 focus:ring-offset-2 dark:bg-brand-600 dark:hover:bg-brand-700 dark:focus:ring-offset-slate-900"
      >
        {initial}
      </button>

      {open && (
        <div className="absolute right-0 top-10 z-50 w-52 rounded-2xl border border-slate-200 bg-white py-2 shadow-lg dark:border-slate-700 dark:bg-slate-800 dark:shadow-slate-950/40">
          {/* Identity */}
          <div className="border-b border-slate-100 px-4 pb-3 pt-2 dark:border-slate-700">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">{username}</p>
            <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">Role: {role === 'TEACHER' ? 'Teacher' : 'Student'}</p>
          </div>

          {/* Navigation */}
          <div className="py-1">
            {role === 'TEACHER' ? (
              <DropdownLink to={ROUTES.TEACHER_TESTS} onClick={() => setOpen(false)}>
                My Tests
              </DropdownLink>
            ) : (
              <>
                <DropdownLink to={ROUTES.STUDENT_DASHBOARD} onClick={() => setOpen(false)}>
                  Dashboard
                </DropdownLink>
                <DropdownLink to={ROUTES.STUDENT_TESTS} onClick={() => setOpen(false)}>
                  My Tests
                </DropdownLink>
              </>
            )}
          </div>

          {/* Logout */}
          <div className="border-t border-slate-100 pt-1 dark:border-slate-700">
            <button
              onClick={() => { setOpen(false); onLogout(); }}
              className="w-full px-4 py-2 text-left text-sm font-medium text-red-600 hover:bg-red-50 transition-colors dark:text-red-400 dark:hover:bg-red-950/30"
            >
              Logout
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function DropdownLink({ to, onClick, children }: { to: string; onClick: () => void; children: ReactNode }) {
  return (
    <Link
      to={to}
      onClick={onClick}
      className="block px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 transition-colors dark:text-slate-200 dark:hover:bg-slate-700/60"
    >
      {children}
    </Link>
  );
}

// ─── Nav link ─────────────────────────────────────────────────────────────────

function NavLink({ to, active, children }: { to: string; active: boolean; children: ReactNode }) {
  return (
    <Link
      to={to}
      className={[
        'text-sm font-medium transition-colors',
        active
          ? 'text-brand-700 dark:text-brand-400'
          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
      ].join(' ')}
    >
      {children}
    </Link>
  );
}

// ─── Icons ────────────────────────────────────────────────────────────────────

function HexIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
      <path
        d="M11 1.5L19.66 6.5V16.5L11 21.5L2.34 16.5V6.5L11 1.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="11" cy="11" r="2.5" fill="currentColor" />
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
      <path
        d="M2.5 10H17.5M2.5 5H17.5M2.5 15H17.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
      <path
        d="M5 5L15 15M15 5L5 15"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

// ─── Navbar ───────────────────────────────────────────────────────────────────

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const { isAuthenticated, user, clearAuth } = useAuthStore();
  const role = user?.role ?? null;
  const username = user?.username ?? '';

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenuOpen(false);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const handleLogout = async () => {
    try { await logout(); } catch { /* cookie cleared server-side; ignore network errors */ }
    clearAuth();
    navigate(ROUTES.HOME);
  };

  return (
    <header
      className={[
        'fixed top-0 z-50 w-full transition-all duration-200',
        scrolled
          ? 'bg-white shadow-sm dark:bg-slate-900 dark:shadow-slate-950/40'
          : 'bg-white/90 backdrop-blur-sm dark:bg-slate-900/90',
      ].join(' ')}
    >
      <Container>
        <nav className="flex h-16 items-center justify-between">
          {/* Logo */}
          <Link to={ROUTES.HOME} className="flex items-center gap-2.5">
            <HexIcon />
            <span className="flex flex-col leading-tight">
              <span className="text-xl font-bold text-brand-700 dark:text-brand-400">{BRAND.name}</span>
              <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
                {BRAND.tagline}
              </span>
            </span>
          </Link>

          {/* Desktop center links */}
          {!isAuthenticated && (
            <div className="hidden items-center gap-8 md:flex">
              <NavLink to={ROUTES.INSTITUTES} active={pathname === ROUTES.INSTITUTES}>
                Institutes
              </NavLink>
              <NavLink to={ROUTES.ABOUT} active={pathname === ROUTES.ABOUT}>
                About
              </NavLink>
              <NavLink to={ROUTES.CONTACT} active={pathname === ROUTES.CONTACT}>
                Contact
              </NavLink>
            </div>
          )}

          {isAuthenticated && role === 'STUDENT' && (
            <div className="hidden items-center gap-8 md:flex">
              <NavLink to={ROUTES.STUDENT_DASHBOARD} active={pathname === ROUTES.STUDENT_DASHBOARD}>
                Dashboard
              </NavLink>
              <NavLink to={ROUTES.STUDENT_TESTS} active={pathname === ROUTES.STUDENT_TESTS}>
                My Tests
              </NavLink>
            </div>
          )}

          {isAuthenticated && role === 'TEACHER' && (
            <div className="hidden items-center gap-8 md:flex">
              <NavLink to={ROUTES.TEACHER_TESTS} active={pathname === ROUTES.TEACHER_TESTS}>
                My Tests
              </NavLink>
            </div>
          )}

          {/* Desktop right */}
          <div className="hidden items-center gap-2 md:flex">
            <ThemeToggleButton />
            {!isAuthenticated ? (
              <>
                <LoginDropdown />
                <Link
                  to={ROUTES.SIGNUP}
                  className="rounded-xl bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 dark:bg-brand-600 dark:hover:bg-brand-700"
                >
                  Sign Up →
                </Link>
              </>
            ) : (
              <AvatarDropdown
                username={username}
                role={role as 'TEACHER' | 'STUDENT'}
                onLogout={handleLogout}
              />
            )}
          </div>

          {/* Mobile: theme toggle + hamburger */}
          <div className="flex items-center gap-1 md:hidden">
            <ThemeToggleButton />
            <button
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              onClick={() => setMenuOpen((o) => !o)}
              className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {menuOpen ? <CloseIcon /> : <MenuIcon />}
            </button>
          </div>
        </nav>
      </Container>

      {/* Mobile menu */}
      {menuOpen && (
        <div className="border-t border-slate-100 bg-white md:hidden dark:border-slate-800 dark:bg-slate-900">
          <Container>
            <div className="flex flex-col gap-1 py-4">
              {!isAuthenticated ? (
                <>
                  <Link
                    to={ROUTES.INSTITUTES}
                    className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Institutes
                  </Link>
                  <Link
                    to={ROUTES.ABOUT}
                    className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    About
                  </Link>
                  <Link
                    to={ROUTES.CONTACT}
                    className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Contact
                  </Link>
                  <div className="mt-3 flex flex-col gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <Link
                      to={ROUTES.SIGNUP}
                      className="rounded-xl bg-brand-700 px-4 py-3 text-center text-sm font-semibold text-white transition-colors hover:bg-brand-800 dark:bg-brand-600 dark:hover:bg-brand-700"
                    >
                      Sign Up →
                    </Link>
                    <Link
                      to={ROUTES.STUDENT_LOGIN}
                      className="rounded-xl border border-slate-200 px-4 py-3 text-center text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Student Login
                    </Link>
                    <Link
                      to={ROUTES.TEACHER_LOGIN}
                      className="rounded-xl border border-slate-200 px-4 py-3 text-center text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Teacher Login
                    </Link>
                  </div>
                </>
              ) : (
                <>
                  {/* Identity */}
                  <div className="flex items-center gap-3 rounded-lg px-3 py-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-700 text-sm font-bold text-white dark:bg-brand-600">
                      {username.charAt(0).toUpperCase()}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">{username}</p>
                      <p className="text-xs text-slate-400 dark:text-slate-500">
                        {role === 'TEACHER' ? 'Teacher' : 'Student'}
                      </p>
                    </div>
                  </div>

                  <div className="mt-1 border-t border-slate-100 pt-2 dark:border-slate-800">
                    {role === 'TEACHER' ? (
                      <Link
                        to={ROUTES.TEACHER_TESTS}
                        className="block rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        My Tests
                      </Link>
                    ) : (
                      <>
                        <Link
                          to={ROUTES.STUDENT_DASHBOARD}
                          className="block rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Dashboard
                        </Link>
                        <Link
                          to={ROUTES.STUDENT_TESTS}
                          className="block rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          My Tests
                        </Link>
                      </>
                    )}
                  </div>

                  <div className="mt-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                    <button
                      onClick={handleLogout}
                      className="w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
                    >
                      Logout
                    </button>
                  </div>
                </>
              )}
            </div>
          </Container>
        </div>
      )}
    </header>
  );
}
