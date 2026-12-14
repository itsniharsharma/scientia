import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/axios';
import { getMyOrganisations } from '../../lib/organisations.api';

interface TeacherProfile {
  id: string;
  username: string;
  fullName: string | null;
  phone: string | null;
  email: string | null;
  role: string;
  createdAt: string;
  updatedAt: string;
}

async function getTeacherProfile(): Promise<TeacherProfile> {
  const res = await api.get<TeacherProfile>('/teacher/profile');
  return res.data;
}

export default function TeacherProfilePage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['teacher-profile'],
    queryFn: getTeacherProfile,
  });

  const { data: organisations = [] } = useQuery({
    queryKey: ['my-organisations'],
    queryFn: getMyOrganisations,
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
            <p className="font-display text-lg font-bold text-ink-900 dark:text-white">{data.username}</p>
            <p className="text-sm text-ink-500 dark:text-ink-400">Teacher</p>
          </div>
        </div>

        <dl className="mt-4 space-y-3">
          <div className="flex justify-between">
            <dt className="text-sm text-ink-500 dark:text-ink-400">Username</dt>
            <dd className="text-sm font-medium text-ink-800 dark:text-ink-100">{data.username}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-sm text-ink-500 dark:text-ink-400">Role</dt>
            <dd className="text-sm font-medium text-ink-800 dark:text-ink-100">{data.role}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-sm text-ink-500 dark:text-ink-400">Member since</dt>
            <dd className="text-sm font-medium text-ink-800 dark:text-ink-100">{joined}</dd>
          </div>
        </dl>
      </div>

      <div className="card mt-6 p-6">
        <h2 className="section-title mb-1">Schools</h2>
        <p className="mb-3 text-xs text-ink-400 dark:text-ink-500">
          Schools you belong to. Manage students from School management.
        </p>
        {organisations.length === 0 ? (
          <p className="py-4 text-center text-sm text-ink-400 dark:text-ink-500">
            You are not a member of any school yet.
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
