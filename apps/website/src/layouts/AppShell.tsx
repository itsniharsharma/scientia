import { useEffect, useState, type ReactNode } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/auth.store';
import { logout } from '../lib/auth.api';
import { ROUTES } from '../routes';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { Logo } from '../components/ui/Logo';
import { Icon, type IconName } from '../components/ui/Icon';

export interface ShellNavItem {
  to: string;
  label: string;
  short?: string; // label in the phone tab bar
  icon: IconName;
  /** Path prefixes that also count as "here", e.g. a test's detail pages. */
  match?: string[];
  /** Shown in the phone tab bar (max 5). */
  tab?: boolean;
}

export interface ShellNavGroup {
  title?: string;
  items: ShellNavItem[];
}

function isActive(item: ShellNavItem, pathname: string) {
  if (pathname === item.to) return true;
  return (item.match ?? []).some((p) => pathname.startsWith(p));
}

/** The signed-in frame: sidebar on desktop, top bar + tab bar on phones. */
export function AppShell({
  groups,
  roleLabel,
  homeTo,
  footer,
}: {
  groups: ShellNavGroup[];
  roleLabel: string;
  homeTo: string;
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
  const all = groups.flatMap((g) => g.items);
  const tabs = all.filter((i) => i.tab).slice(0, 5);

  useEffect(() => setMenuOpen(false), [pathname]);

  // Lift floating buttons (Help) above the phone tab bar.
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const apply = () => document.documentElement.style.setProperty('--fab-offset', mq.matches ? '4.5rem' : '0px');
    apply();
    mq.addEventListener('change', apply);
    return () => {
      mq.removeEventListener('change', apply);
      document.documentElement.style.removeProperty('--fab-offset');
    };
  }, []);

  const signOut = async () => {
    try { await logout(); } catch { /* cookie cleared server-side; ignore network errors */ }
    clearAuth();
    navigate(ROUTES.HOME);
  };

  return (
    <div className="min-h-screen bg-ink-50 dark:bg-ink-950">
      {/* ── Desktop sidebar ─────────────────────────────────────────────── */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] flex-col border-r border-ink-100 bg-white md:flex dark:border-ink-800 dark:bg-ink-900">
        <div className="flex h-16 items-center px-5">
          <Link to={homeTo} aria-label="Schoolhunt home">
            <Logo size={26} />
          </Link>
        </div>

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
                          'group flex items-center gap-3 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors',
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
      </aside>

      {/* ── Phone top bar ───────────────────────────────────────────────── */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-ink-100 bg-white/95 px-4 backdrop-blur md:hidden dark:border-ink-800 dark:bg-ink-900/95">
        <Link to={homeTo} aria-label="Schoolhunt home">
          <Logo size={24} />
        </Link>
        <div className="flex items-center gap-1">
          <ThemeToggleButton />
          <button
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Account and more"
            aria-expanded={menuOpen}
            className="ml-1 flex h-9 w-9 items-center justify-center rounded-full bg-ink-900 text-sm font-bold text-white dark:bg-white dark:text-ink-900"
          >
            {initial}
          </button>
        </div>
      </header>

      {/* Phone "more" sheet: every page plus sign out */}
      {menuOpen && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button aria-label="Close menu" className="absolute inset-0 bg-ink-950/40" onClick={() => setMenuOpen(false)} />
          <div className="absolute inset-x-0 top-14 max-h-[calc(100vh-3.5rem)] overflow-y-auto rounded-b-2xl border-b border-ink-100 bg-white p-3 shadow-pop dark:border-ink-800 dark:bg-ink-900">
            <div className="flex items-center gap-3 px-3 pb-3 pt-1">
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold text-ink-900 dark:text-white">{display}</p>
                <p className="text-xs text-ink-500 dark:text-ink-400">{roleLabel}{fullName && username ? ` · ${username}` : ''}</p>
              </div>
            </div>
            <ul className="border-t border-ink-100 pt-2 dark:border-ink-800">
              {all.map((item) => {
                const active = isActive(item, pathname);
                return (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      className={[
                        'flex items-center gap-3 rounded-lg px-3 py-3 text-[15px] font-medium',
                        active ? 'bg-brand-50 text-brand-800 dark:bg-brand-950/50 dark:text-brand-300' : 'text-ink-700 dark:text-ink-200',
                      ].join(' ')}
                    >
                      <Icon name={item.icon} size={19} className={active ? 'text-brand-700 dark:text-brand-400' : 'text-ink-400'} />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
            <button
              onClick={() => void signOut()}
              className="mt-2 flex w-full items-center gap-3 rounded-lg border-t border-ink-100 px-3 py-3 text-[15px] font-medium text-red-600 dark:border-ink-800 dark:text-red-400"
            >
              <Icon name="logout" size={19} />
              Sign out
            </button>
          </div>
        </div>
      )}

      {/* ── Content ─────────────────────────────────────────────────────── */}
      <main className="min-w-0 md:pl-[248px]">
        <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-6 sm:px-6 md:pb-12 lg:px-10 lg:pt-10">
          <Outlet />
        </div>
      </main>

      {/* ── Phone tab bar ───────────────────────────────────────────────── */}
      {tabs.length > 0 && (
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-ink-100 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden dark:border-ink-800 dark:bg-ink-900/95"
        >
          <ul className="grid" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
            {tabs.map((item) => {
              const active = isActive(item, pathname);
              return (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    aria-current={active ? 'page' : undefined}
                    className={[
                      'flex flex-col items-center gap-1 pb-2 pt-2.5 text-[11px] font-semibold',
                      active ? 'text-brand-700 dark:text-brand-400' : 'text-ink-500 dark:text-ink-400',
                    ].join(' ')}
                  >
                    <Icon name={item.icon} size={21} strokeWidth={active ? 2.1 : 1.75} />
                    {item.short ?? item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </div>
  );
}
