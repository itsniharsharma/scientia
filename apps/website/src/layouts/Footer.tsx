import { Link } from 'react-router-dom';
import { Container } from '../components/Container';
import { Logo } from '../components/ui/Logo';
import { ROUTES } from '../routes';
import { BRAND } from '../config/brand';

const COLUMNS = [
  {
    title: 'Platform',
    links: [
      { to: ROUTES.SIGNUP, label: 'Register your institute' },
      { to: ROUTES.INSTITUTES, label: 'Institutes on Schoolhunt' },
      { to: ROUTES.SIGNUP, label: 'Create a student account' },
    ],
  },
  {
    title: 'Sign in',
    links: [
      { to: ROUTES.STUDENT_LOGIN, label: 'Student login' },
      { to: ROUTES.TEACHER_LOGIN, label: 'Teacher login' },
    ],
  },
  {
    title: 'Company',
    links: [
      { to: ROUTES.ABOUT, label: 'About us' },
      { to: ROUTES.CONTACT, label: 'Contact' },
    ],
  },
];

export function Footer() {
  return (
    <footer className="bg-ink-950 text-ink-300">
      <Container>
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 py-12 sm:py-16 md:grid-cols-[1.4fr_repeat(3,1fr)] md:gap-12">
          <div className="col-span-2 md:col-span-1">
            <Link to={ROUTES.HOME} aria-label="Schoolhunt home">
              <Logo inverted />
            </Link>
            <p className="mt-5 max-w-xs text-sm leading-relaxed text-ink-400">{BRAND.description}</p>
            {(BRAND.contact.email || BRAND.contact.phone) && (
              <div className="mt-5 space-y-1.5 text-sm">
                {BRAND.contact.email && (
                  <a href={`mailto:${BRAND.contact.email}`} className="block text-ink-200 hover:text-white">
                    {BRAND.contact.email}
                  </a>
                )}
                {BRAND.contact.phone && (
                  <a href={`tel:${BRAND.contact.phone.replace(/\s/g, '')}`} className="block text-ink-200 hover:text-white">
                    {BRAND.contact.phone}
                  </a>
                )}
              </div>
            )}
          </div>
          {COLUMNS.map((col) => (
            <div key={col.title}>
              <h3 className="font-sans text-xs font-semibold uppercase tracking-[0.1em] text-ink-500">{col.title}</h3>
              <ul className="mt-4 space-y-3">
                {col.links.map((l) => (
                  <li key={l.label}>
                    <Link to={l.to} className="text-sm text-ink-300 transition-colors hover:text-white">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-3 border-t border-white/10 py-6 text-[13px] text-ink-500 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} {BRAND.name}. All rights reserved.</p>
          <p>{BRAND.tagline}</p>
        </div>
      </Container>
    </footer>
  );
}
