import { Link } from 'react-router-dom';
import { ROUTES } from '../routes';
import { Icon } from '../components/ui/Icon';
import { AppShell, type ShellNavGroup } from './AppShell';

const GROUPS: ShellNavGroup[] = [
  {
    items: [
      { to: ROUTES.TEACHER_TESTS, label: 'Tests', icon: 'clipboard', tab: true, match: ['/teacher/tests/'] },
      { to: ROUTES.TEACHER_BATCHES, label: 'Batches', icon: 'layers', tab: true, match: ['/teacher/batches/'] },
      { to: ROUTES.TEACHER_STUDENTS, label: 'Students', icon: 'users', tab: true },
    ],
  },
  {
    title: 'School',
    items: [
      { to: ROUTES.TEACHER_SCHOOL, label: 'School profile', short: 'School', icon: 'building', tab: true },
      { to: ROUTES.TEACHER_PROFILE, label: 'My profile', short: 'Profile', icon: 'user', tab: true },
    ],
  },
];

export function TeacherLayout() {
  return (
    <AppShell
      groups={GROUPS}
      roleLabel="Teacher"
      homeTo={ROUTES.TEACHER_TESTS}
      footer={
        <Link to={ROUTES.TEACHER_TEST_NEW} className="btn btn-primary w-full">
          <Icon name="plus" size={16} strokeWidth={2.25} />
          New test
        </Link>
      }
    />
  );
}
