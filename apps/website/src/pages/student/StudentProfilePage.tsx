import { useQuery } from '@tanstack/react-query';
import { getStudentProfile } from '../../lib/student.api';
import { getMyStudentOrganisations } from '../../lib/organisations.api';

export default function StudentProfilePage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['student-profile'],
    queryFn: getStudentProfile,
  });

  const { data: organisations = [] } = useQuery({
    queryKey: ['my-student-organisations'],
    queryFn: getMyStudentOrganisations,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand-700 border-t-transparent" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="notice notice-error">
        Failed to load profile.
      </div>
    );
  }

  const initial = data.username.charAt(0).toUpperCase();
  const joined = new Date(data.createdAt).toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="max-w-lg">
      <h1 className="page-title mb-6">Profile</h1>

      <div className="card p-5 sm:p-6">
        <div className="flex items-center gap-4 pb-5 border-b border-ink-100 dark:border-ink-700">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-700 text-xl font-bold text-white dark:bg-brand-600">
            {initial}
          </div>
          <div>
            <p className="font-display text-lg font-bold text-ink-900 dark:text-white">{data.fullName}</p>
            <p className="text-sm text-ink-500 dark:text-ink-400">Student · @{data.username}</p>
          </div>
        </div>

        <dl className="mt-4 space-y-3">
          <div className="flex justify-between">
            <dt className="text-sm text-ink-500 dark:text-ink-400">Username</dt>
            <dd className="text-sm font-medium text-ink-800 dark:text-ink-100">{data.username}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-sm text-ink-500 dark:text-ink-400">Full Name</dt>
            <dd className="text-sm font-medium text-ink-800 dark:text-ink-100">{data.fullName}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-sm text-ink-500 dark:text-ink-400">Phone</dt>
            <dd className="text-sm font-medium text-ink-800 dark:text-ink-100">{data.phone}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-sm text-ink-500 dark:text-ink-400">Role</dt>
            <dd className="text-sm font-medium text-ink-800 dark:text-ink-100">{data.role.charAt(0) + data.role.slice(1).toLowerCase()}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-sm text-ink-500 dark:text-ink-400">Member since</dt>
            <dd className="text-sm font-medium text-ink-800 dark:text-ink-100">{joined}</dd>
          </div>
        </dl>
      </div>

      <div className="card mt-6 p-6">
        <h2 className="section-title mb-1">Enrolled Schools</h2>
        <p className="mb-3 text-xs text-ink-400 dark:text-ink-500">
          Assigned by your teacher. Contact them to change your school.
        </p>
        {organisations.length === 0 ? (
          <p className="py-4 text-center text-sm text-ink-400 dark:text-ink-500">
            You are not part of any school yet.
          </p>
        ) : (
          <ul className="divide-y divide-ink-100 dark:divide-ink-700">
            {organisations.map((org) => (
              <li key={org.organisationId} className="py-2.5 text-sm font-medium text-ink-800 dark:text-ink-100">
                {org.organisationName}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
