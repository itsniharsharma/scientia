import { useEffect, useState, type ReactNode } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/auth.store';
import { logout } from '../lib/auth.api';
import { ROUTES } from '../routes';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { Logo } from '../components/ui/Logo';
import { toggleHelpdesk } from '../components/helpdesk/toggle';
import { Icon, type IconName } from '../components/ui/Icon';

export interface ShellNavItem {
  to: string;
  label: string;
  icon: IconName;
  /** Path prefixes that also count as "here", e.g. a test's detail pages. */
  match?: string[];
}

export interface ShellNavGroup {
  title?: string;
  items: ShellNavItem[];
}

function isActive(item: ShellNavItem, pathname: string) {
  if (pathname === item.to) return true;
  return (item.match ?? []).some((p) => pathname.startsWith(p));
}

/** The signed-in frame: sidebar on desktop; on phones the same sidebar slides in from a menu button. */
export function AppShell({
  groups,
  roleLabel,
  homeTo,
  profileTo,
  footer,
}: {
  groups: ShellNavGroup[];
  roleLabel: string;
  homeTo: string;
  profileTo: string;
  footer?: ReactNode;
}) {
  const { user, clearAuth } = useAuthStore();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  const username = user && 'username' in user ? user.username : '';
  const fullName = user && 'fullName' in user && user.fullName ? user.fullName : '';
  const display = fullName || username;
  const initial = (display || '?').charAt(0).toUpperCase();
  const current = groups.flatMap((g) => g.items).find((i) => isActive(i, pathname));

  useEffect(() => setMenuOpen(false), [pathname]);

  // While the phone menu is open: Esc closes it and the page behind can't scroll.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [menuOpen]);

  const signOut = async () => {
    try { await logout(); } catch { /* cookie cleared server-side; ignore network errors */ }
    clearAuth();
    navigate(ROUTES.HOME);
  };

  const sidebarBody = (
    <>
    <nav className="flex-1 overflow-y-auto px-3 pb-4 pt-2" aria-label="Main">
      {groups.map((g, gi) => (
        <div key={gi} className={gi > 0 ? 'mt-6' : ''}>
          {g.title && <p className="eyebrow mb-2 px-3">{g.title}</p>}
          <ul className="space-y-0.5">
            {g.items.map((item) => {
              const active = isActive(item, pathname);
              return (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    aria-current={active ? 'page' : undefined}
                    className={[
                      'group flex items-center gap-3 rounded-lg px-3 py-3 text-[15px] font-medium transition-colors md:py-2 md:text-[14px]',
                      active
                        ? 'bg-brand-50 text-brand-800 dark:bg-brand-950/50 dark:text-brand-300'
                        : 'text-ink-600 hover:bg-ink-50 hover:text-ink-900 dark:text-ink-300 dark:hover:bg-ink-800 dark:hover:text-white',
                    ].join(' ')}
                  >
                    <Icon
                      name={item.icon}
                      size={18}
                      className={active ? 'text-brand-700 dark:text-brand-400' : 'text-ink-400 group-hover:text-ink-600 dark:text-ink-500 dark:group-hover:text-ink-300'}
                    />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>

    {footer && <div className="px-3 pb-3">{footer}</div>}

    <div className="border-t border-ink-100 p-3 dark:border-ink-800">
      <div className="flex items-center gap-3 rounded-lg px-2 py-2">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink-900 text-sm font-bold text-white dark:bg-white dark:text-ink-900">
          {initial}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink-900 dark:text-white">{display}</p>
          <p className="truncate text-xs text-ink-500 dark:text-ink-400">{roleLabel}</p>
        </div>
        <ThemeToggleButton className="h-8 w-8" />
      </div>
      <button
        onClick={() => void signOut()}
        className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium text-ink-500 transition-colors hover:bg-ink-50 hover:text-ink-900 dark:text-ink-400 dark:hover:bg-ink-800 dark:hover:text-white"
      >
        <Icon name="logout" size={16} />
        Sign out
      </button>
    </div>
    </>
  );

  return (
    <div className="min-h-screen bg-ink-50 dark:bg-ink-950">
      {/* ── Desktop sidebar ─────────────────────────────────────────────── */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] flex-col border-r border-ink-100 bg-white md:flex dark:border-ink-800 dark:bg-ink-900">
        <div className="flex h-16 items-center px-5">
          <Link to={homeTo} aria-label="Schoolhunt home">
            <Logo size={26} />
          </Link>
        </div>

        {sidebarBody}
      </aside>

      {/* ── Phone top bar ───────────────────────────────────────────────── */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-ink-100 bg-white/95 px-2 backdrop-blur md:hidden dark:border-ink-800 dark:bg-ink-900/95">
        <button
          onClick={() => setMenuOpen(true)}
          aria-label="Open menu"
          aria-expanded={menuOpen}
          aria-controls="phone-menu"
          className="flex h-11 items-center gap-2 rounded-lg px-2.5 text-ink-800 hover:bg-ink-50 active:bg-ink-100 dark:text-ink-100 dark:hover:bg-ink-800"
        >
          <Icon name="menu" size={24} strokeWidth={2} />
          <span className="text-[15px] font-semibold">{current?.label ?? 'Menu'}</span>
        </button>
        <div className="ml-auto flex items-center gap-1 pr-1.5">
          <button
            onClick={toggleHelpdesk}
            data-helpdesk-toggle
            aria-label="Help"
            className="flex h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-ink-600 hover:bg-ink-50 active:bg-ink-100 dark:text-ink-300 dark:hover:bg-ink-800"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z" />
            </svg>
            Help
          </button>
          <Link
            to={profileTo}
            aria-label="My profile"
            className="flex h-10 w-10 items-center justify-center rounded-full"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ink-900 text-[13px] font-bold text-white dark:bg-white dark:text-ink-900">
              {initial}
            </span>
          </Link>
        </div>
      </header>

      {/* Phone menu: the sidebar, sliding in from the left */}
      <div
        className={`fixed inset-0 z-50 md:hidden ${menuOpen ? 'visible' : 'invisible delay-200'}`}
        aria-hidden={!menuOpen}
      >
        <button
          tabIndex={-1}
          aria-label="Close menu"
          onClick={() => setMenuOpen(false)}
          className={`absolute inset-0 bg-ink-950/50 transition-opacity duration-200 ${menuOpen ? 'opacity-100' : 'opacity-0'}`}
        />
        <aside
          id="phone-menu"
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
          className={`absolute inset-y-0 left-0 flex w-[84%] max-w-[300px] flex-col bg-white shadow-pop transition-transform duration-200 ease-out dark:bg-ink-900 ${menuOpen ? 'translate-x-0' : '-translate-x-full'}`}
        >
          <div className="flex h-14 items-center justify-between border-b border-ink-100 pl-5 pr-2 dark:border-ink-800">
            <Logo size={24} />
            <button
              onClick={() => setMenuOpen(false)}
              aria-label="Close menu"
              className="flex h-11 w-11 items-center justify-center rounded-lg text-ink-500 hover:bg-ink-50 hover:text-ink-900 dark:text-ink-400 dark:hover:bg-ink-800 dark:hover:text-white"
            >
              <Icon name="x" size={22} />
            </button>
          </div>
          {sidebarBody}
        </aside>
      </div>

      {/* ── Content ─────────────────────────────────────────────────────── */}
      <main className="min-w-0 md:pl-[248px]">
        <div className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6 sm:px-6 md:pb-12 lg:px-10 lg:pt-10">
          <Outlet />
        </div>
      </main>

    </div>
  );
}
