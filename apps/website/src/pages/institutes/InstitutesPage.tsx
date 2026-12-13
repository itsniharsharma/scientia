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
      <section className="bg-slate-50 py-12 sm:py-20 lg:py-24 dark:bg-slate-800/40">
        <Container narrow>
          <div className="text-center">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-5xl dark:text-white">
              Institutes on {BRAND.name}
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-slate-600 dark:text-slate-300">
              Schools, coaching institutes and tuition centres that run their exams on {BRAND.name}. Create one
              student account and join any of them.
            </p>
            <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
              <Link
                to={ROUTES.SIGNUP}
                className="inline-flex rounded-xl bg-brand-700 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-800 dark:bg-brand-600 dark:hover:bg-brand-700"
              >
                Create a student account
              </Link>
              <Link
                to={ROUTES.SIGNUP}
                className="inline-flex rounded-xl border border-slate-200 bg-white px-6 py-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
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
            <p className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
              No institutes have registered yet — yours could be the first.
            </p>
          ) : (
            <>
              <p className="mb-6 text-sm text-slate-500 dark:text-slate-400">
                {institutes.length} institute{institutes.length === 1 ? '' : 's'}
              </p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
