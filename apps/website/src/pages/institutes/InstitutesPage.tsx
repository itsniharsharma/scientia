import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Container } from '../../components/Container';
import { Section } from '../../components/Section';
import { InstituteCard } from '../../components/InstituteCard';
import { listInstituteDirectory } from '../../lib/organisations.api';
import { ROUTES } from '../../routes';
import { BRAND } from '../../config/brand';

// Public directory of every institute on the platform.
export function InstitutesPage() {
  const { data: institutes = [], isLoading, isError } = useQuery({
    queryKey: ['institute-directory'],
    queryFn: listInstituteDirectory,
  });

  return (
    <>
      <section className="border-b border-ink-100 dark:border-ink-800">
        <Container>
          <div className="max-w-3xl py-14 sm:py-20">
            <p className="eyebrow text-brand-700 dark:text-brand-400">Directory</p>
            <h1 className="mt-4 font-display text-4xl font-extrabold tracking-tight text-ink-950 sm:text-5xl dark:text-white">
              Institutes on {BRAND.name}
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-ink-600 dark:text-ink-300">
              Schools, coaching institutes and tuition centres that run their exams on {BRAND.name}. Create one
              student account and join any of them.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link
                to={ROUTES.SIGNUP}
                className="btn btn-primary btn-lg inline-flex"
              >
                Create a student account
              </Link>
              <Link
                to={ROUTES.SIGNUP}
                className="btn btn-secondary btn-lg inline-flex"
              >
                Register your institute
              </Link>
            </div>
          </div>
        </Container>
      </section>

      <Section>
        <Container>
          {isLoading ? (
            <div className="flex items-center justify-center py-16">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand-700 border-t-transparent" />
            </div>
          ) : isError ? (
            <p className="py-16 text-center text-sm text-red-600 dark:text-red-400">
              Couldn't load institutes. Please try again shortly.
            </p>
          ) : institutes.length === 0 ? (
            <p className="py-16 text-center text-sm text-ink-500 dark:text-ink-400">
              No institutes have registered yet — yours could be the first.
            </p>
          ) : (
            <>
              <p className="mb-6 text-sm text-ink-500 dark:text-ink-400">
                {institutes.length} institute{institutes.length === 1 ? '' : 's'}
              </p>
              <div className="list-stack sm:grid sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
                {institutes.map((inst) => (
                  <InstituteCard key={inst.id} institute={inst} />
                ))}
              </div>
            </>
          )}
        </Container>
      </Section>
    </>
  );
}
