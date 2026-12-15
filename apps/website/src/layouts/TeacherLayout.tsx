import { ROUTES } from '../routes';
import { AppShell, type ShellNavGroup } from './AppShell';

const GROUPS: ShellNavGroup[] = [
  {
    items: [
      { to: ROUTES.TEACHER_TESTS, label: 'Tests', icon: 'clipboard', match: ['/teacher/tests/'] },
      { to: ROUTES.TEACHER_BATCHES, label: 'Batches', icon: 'layers', match: ['/teacher/batches/'] },
    ],
  },
  {
    title: 'School',
    items: [
      { to: ROUTES.TEACHER_STUDENTS, label: 'School management', icon: 'users' },
      { to: ROUTES.TEACHER_SCHOOL, label: 'School profile', icon: 'building' },
      { to: ROUTES.TEACHER_PROFILE, label: 'My profile', icon: 'user' },
    ],
  },
];

export function TeacherLayout() {
  return (
    <AppShell
      groups={GROUPS}
      roleLabel="Teacher"
      homeTo={ROUTES.TEACHER_TESTS}
      profileTo={ROUTES.TEACHER_PROFILE}
    />
  );
}
