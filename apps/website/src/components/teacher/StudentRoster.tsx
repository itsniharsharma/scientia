import { useEffect, useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../lib/api-error';
import type { StudentRecordInput } from '../../lib/organisations.api';
import { Icon } from '../ui/Icon';

export interface RosterStudent {
  studentId: string;
  fullName: string;
  username: string;
  phone: string;
  email: string | null;
  joinedAt: string;
}

const joinedOn = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** "Add a student" card: one username field and an Assign button. */
export function AssignStudentForm({
  assign,
  onAdded,
  hint,
}: {
  assign: (username: string) => Promise<{ studentId: string }>;
  onAdded: (studentId: string) => void;
  hint: ReactNode;
}) {
  const [username, setUsername] = useState('');
  const [error, setError] = useState('');

  const mutation = useMutation({
    mutationFn: () => assign(username.trim().replace(/^@/, '')),
    onSuccess: (added) => {
      setUsername('');
      onAdded(added.studentId);
    },
    onError: (err) => setError(getApiErrorMessage(err, 'Could not add this student.')),
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setError('');
        if (!username.trim().replace(/^@/, '')) {
          setError('Enter the student’s username');
          return;
        }
        mutation.mutate();
      }}
      className="card p-4 sm:p-5"
    >
      <label htmlFor="assign-username" className="label">
        Add a student
      </label>
      <div className="mt-1.5 flex gap-2">
        <div className="relative min-w-0 flex-1">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-400">@</span>
          <input
            id="assign-username"
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              setError('');
            }}
            placeholder="their username"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className={`${error ? 'input input-error' : 'input'} pl-8`}
          />
        </div>
        <button type="submit" disabled={mutation.isPending} className="btn btn-primary shrink-0 px-5 sm:w-32">
          {mutation.isPending ? 'Assigning…' : 'Assign'}
        </button>
      </div>
      {error ? <p className="field-error">{error}</p> : <p className="field-hint">{hint}</p>}
    </form>
  );
}

/** Fixes a student's name, phone or email. A sheet on phones, a dialog on larger screens. */
function EditStudentDialog({
  student,
  save,
  onClose,
}: {
  student: RosterStudent;
  save: (data: StudentRecordInput) => Promise<void>;
  onClose: () => void;
}) {
  const [fullName, setFullName] = useState(student.fullName);
  const [phone, setPhone] = useState(student.phone);
  const [email, setEmail] = useState(student.email ?? '');
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const mutation = useMutation({
    mutationFn: () => save({ fullName: fullName.trim(), phone: phone.trim(), email: email.trim() || null }),
    onSuccess: onClose,
    onError: (err) => {
      const details = (err as { response?: { data?: { details?: { message?: string }[] } } }).response?.data?.details;
      setError(details?.[0]?.message ?? getApiErrorMessage(err, 'Could not save the changes.'));
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!fullName.trim()) return setError('Enter the student’s name');
    if (!/^[6-9]\d{9}$/.test(phone.trim())) return setError('Enter a 10-digit mobile number');
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Enter a valid email, or leave it empty');
    mutation.mutate();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <button aria-label="Close" tabIndex={-1} onClick={onClose} className="absolute inset-0 bg-ink-950/50" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-student-title"
        className="relative w-full rounded-t-2xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-pop sm:max-w-sm sm:rounded-xl sm:p-6 dark:bg-ink-900"
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-ink-200 sm:hidden dark:bg-ink-700" aria-hidden="true" />
        <h2 id="edit-student-title" className="font-display text-lg font-bold text-ink-900 dark:text-white">
          Edit student
        </h2>
        <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">@{student.username}</p>
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="edit-student-name" className="label">Student name</label>
            <input
              id="edit-student-name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              autoFocus
              className="input mt-1.5"
            />
          </div>
          <div>
            <label htmlFor="edit-student-phone" className="label">Phone</label>
            <input
              id="edit-student-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              inputMode="numeric"
              maxLength={10}
              className="input tabular mt-1.5"
            />
          </div>
          <div>
            <label htmlFor="edit-student-email" className="label">Email</label>
            <input
              id="edit-student-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Optional"
              autoCapitalize="none"
              spellCheck={false}
              className="input mt-1.5"
            />
          </div>
          {error && <p className="field-error">{error}</p>}
          <div className="grid grid-cols-2 gap-2.5 pt-1 sm:flex sm:justify-end">
            <button type="button" onClick={onClose} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={mutation.isPending} className="btn btn-primary">
              {mutation.isPending ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/** Student name | Username | Phone | Email | Joined | Edit, Remove. Edit shows only when `edit` is given. */
export function StudentsTable({
  students,
  highlightId,
  remove,
  edit,
  confirmText,
  removeLabel,
}: {
  students: RosterStudent[];
  highlightId: string | null;
  remove: (studentId: string) => Promise<void>;
  edit?: (studentId: string, data: StudentRecordInput) => Promise<void>;
  confirmText: (s: RosterStudent) => string;
  removeLabel: (s: RosterStudent) => string;
}) {
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<RosterStudent | null>(null);

  const mutation = useMutation({
    mutationFn: remove,
    onError: (err) => setError(getApiErrorMessage(err, 'Could not remove this student.')),
  });

  const onRemove = (s: RosterStudent) => {
    if (!window.confirm(confirmText(s))) return;
    setError('');
    mutation.mutate(s.studentId);
  };

  return (
    <>
      {error && (
        <div role="alert" className="notice notice-error mb-3">
          {error}
        </div>
      )}
      {/* Phones: one row per student, details stacked. */}
      <ul className="card divide-y divide-ink-100 overflow-hidden sm:hidden dark:divide-ink-800">
        {students.map((s) => {
          const removing = mutation.isPending && mutation.variables === s.studentId;
          const isNew = s.studentId === highlightId;
          return (
            <li
              key={s.studentId}
              className={['flex items-start gap-3 px-4 py-3.5', isNew ? 'bg-brand-50/70 dark:bg-brand-950/30' : '', removing ? 'opacity-50' : ''].join(' ')}
            >
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink-100 text-[13px] font-bold text-ink-600 dark:bg-ink-800 dark:text-ink-300">
                {s.fullName.charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 truncate text-[15px] font-semibold text-ink-900 dark:text-white">
                  <span className="truncate">{s.fullName}</span>
                  {isNew && <span className="badge badge-green shrink-0">New</span>}
                </p>
                <p className="truncate text-[13px] text-ink-500 dark:text-ink-400">
                  @{s.username} · <span className="tabular">{s.phone}</span>
                </p>
                <p className="mt-0.5 truncate text-xs text-ink-400 dark:text-ink-500">
                  Joined {joinedOn(s.joinedAt)}
                  {s.email && ` · ${s.email}`}
                </p>
              </div>
              {edit && (
                <button
                  onClick={() => setEditing(s)}
                  aria-label={`Edit ${s.fullName}`}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-ink-400 hover:bg-ink-100 hover:text-ink-700 active:bg-ink-100 dark:text-ink-500 dark:hover:bg-ink-800 dark:hover:text-ink-200"
                >
                  <Icon name="edit" size={17} />
                </button>
              )}
              <button
                onClick={() => onRemove(s)}
                disabled={removing}
                aria-label={removeLabel(s)}
                className="-mr-1.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-ink-400 hover:bg-red-50 hover:text-red-600 active:bg-red-50 active:text-red-600 dark:text-ink-500 dark:hover:bg-red-950/30 dark:hover:text-red-400"
              >
                <Icon name="trash" size={17} />
              </button>
            </li>
          );
        })}
      </ul>

      <div className="card hidden overflow-hidden sm:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] whitespace-nowrap text-left text-sm">
            <thead>
              <tr className="border-b border-ink-100 bg-ink-50/70 text-xs font-semibold text-ink-500 dark:border-ink-800 dark:bg-ink-900/60 dark:text-ink-400">
                <th scope="col" className="px-5 py-3">Student name</th>
                <th scope="col" className="px-5 py-3">Username</th>
                <th scope="col" className="px-5 py-3">Phone</th>
                <th scope="col" className="px-5 py-3">Email</th>
                <th scope="col" className="px-5 py-3">Joined</th>
                <th scope="col" className="px-5 py-3 text-right">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100 dark:divide-ink-800">
              {students.map((s) => {
                const removing = mutation.isPending && mutation.variables === s.studentId;
                const isNew = s.studentId === highlightId;
                return (
                  <tr
                    key={s.studentId}
                    className={[
                      'transition-colors',
                      isNew ? 'bg-brand-50/70 dark:bg-brand-950/30' : 'hover:bg-ink-50/60 dark:hover:bg-ink-800/30',
                      removing ? 'opacity-50' : '',
                    ].join(' ')}
                  >
                    <td className="px-5 py-3.5 font-medium text-ink-900 dark:text-white">
                      <span className="flex items-center gap-2">
                        {s.fullName}
                        {isNew && <span className="badge badge-green">New</span>}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-ink-600 dark:text-ink-300">@{s.username}</td>
                    <td className="tabular px-5 py-3.5 text-ink-600 dark:text-ink-300">{s.phone}</td>
                    <td className="max-w-[220px] truncate px-5 py-3.5 text-ink-600 dark:text-ink-300" title={s.email ?? undefined}>
                      {s.email ?? <span className="text-ink-400">—</span>}
                    </td>
                    <td className="tabular px-5 py-3.5 text-ink-600 dark:text-ink-300">{joinedOn(s.joinedAt)}</td>
                    <td className="px-5 py-2.5 text-right">
                      {edit && (
                        <button
                          onClick={() => setEditing(s)}
                          aria-label={`Edit ${s.fullName}`}
                          className="btn btn-sm btn-ghost mr-1"
                        >
                          <Icon name="edit" size={15} />
                          Edit
                        </button>
                      )}
                      <button
                        onClick={() => onRemove(s)}
                        disabled={removing}
                        aria-label={removeLabel(s)}
                        className="btn btn-sm btn-ghost text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/30"
                      >
                        <Icon name="trash" size={15} />
                        {removing ? 'Removing…' : 'Remove'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {edit && editing && (
        <EditStudentDialog
          student={editing}
          save={(data) => edit(editing.studentId, data)}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
