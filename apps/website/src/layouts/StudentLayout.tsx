import { useEffect } from 'react';
import { flushStoredIntegrityEvents } from '../lib/useExamIntegrity';
import { ROUTES } from '../routes';
import { AppShell, type ShellNavGroup } from './AppShell';

const GROUPS: ShellNavGroup[] = [
  {
    items: [
      { to: ROUTES.STUDENT_DASHBOARD, label: 'Home', icon: 'home' },
      {
        to: ROUTES.STUDENT_UPCOMING_TESTS,
        label: 'Tests',
        icon: 'clipboard',
        match: [ROUTES.STUDENT_TESTS, '/student/tests/'],
      },
      {
        to: ROUTES.STUDENT_RECENT_TESTS,
        label: 'Results',
        icon: 'chart',
        match: ['/student/attempts/'],
      },
      { to: ROUTES.STUDENT_BATCHES, label: 'Batches', icon: 'users', match: ['/student/batches/'] },
    ],
  },
  {
    title: 'Account',
    items: [
      { to: ROUTES.STUDENT_COMMUNITY, label: 'Institutes', icon: 'building' },
      { to: ROUTES.STUDENT_PROFILE, label: 'Profile', icon: 'user' },
    ],
  },
];

export function StudentLayout() {
  // Deliver exam-integrity events still queued from an earlier exam (e.g. the
  // connection dropped right after submitting).
  useEffect(() => {
    flushStoredIntegrityEvents();
  }, []);

  return <AppShell groups={GROUPS} roleLabel="Student" homeTo={ROUTES.STUDENT_DASHBOARD} profileTo={ROUTES.STUDENT_PROFILE} />;
}
