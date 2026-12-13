import { Link } from 'react-router-dom';
import { Container } from '../components/Container';
import { ROUTES } from '../routes';
import { BRAND } from '../config/brand';

const quickLinks = [
  { to: ROUTES.HOME, label: 'Home' },
  { to: ROUTES.ABOUT, label: 'About' },
  { to: ROUTES.CONTACT, label: 'Contact' },
  { to: ROUTES.STUDENT_LOGIN, label: 'Student Login' },
  { to: ROUTES.TEACHER_LOGIN, label: 'Teacher Login' },
];

export function Footer() {
  return (
    <footer className="border-t border-slate-100 bg-white dark:border-slate-800 dark:bg-slate-900">
      <Container>
        <div className="grid grid-cols-1 gap-8 py-12 sm:gap-12 sm:py-16 sm:grid-cols-2 md:grid-cols-3">
          <div>
            <Link
              to={ROUTES.HOME}
              className="flex items-center gap-2.5 text-xl font-bold text-brand-700 dark:text-brand-400"
            >
              <HexIcon />
              {BRAND.name}
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-slate-500 dark:text-slate-400">
              {BRAND.description}
            </p>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-500">
              Quick Links
            </h3>
            <ul className="mt-4 space-y-3">
              {quickLinks.map((link) => (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    className="text-sm text-slate-600 transition-colors hover:text-brand-700 dark:text-slate-300 dark:hover:text-brand-400"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {(BRAND.contact.email || BRAND.contact.phone) && (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-500">
                Contact
              </h3>
              <ul className="mt-4 space-y-3">
                {BRAND.contact.email && (
                  <li>
                    <a
                      href={`mailto:${BRAND.contact.email}`}
                      className="text-sm text-slate-600 transition-colors hover:text-brand-700 dark:text-slate-300 dark:hover:text-brand-400"
                    >
                      {BRAND.contact.email}
                    </a>
                  </li>
                )}
                {BRAND.contact.phone && (
                  <li>
                    <a
                      href={`tel:${BRAND.contact.phone.replace(/\s/g, '')}`}
                      className="text-sm text-slate-600 transition-colors hover:text-brand-700 dark:text-slate-300 dark:hover:text-brand-400"
                    >
                      {BRAND.contact.phone}
                    </a>
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>

        <div className="flex flex-col items-center justify-between gap-4 border-t border-slate-100 py-6 sm:flex-row dark:border-slate-800">
          <p className="text-sm text-slate-400 dark:text-slate-500">
            © {new Date().getFullYear()} {BRAND.name}. All rights reserved.
          </p>
          <p className="text-sm text-slate-400 dark:text-slate-500">{BRAND.tagline}</p>
        </div>
      </Container>
    </footer>
  );
}

function HexIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 22 22" fill="none">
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
