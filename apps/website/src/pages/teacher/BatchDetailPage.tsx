import { useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getBatch, addStudentToBatch, removeStudentFromBatch } from '../../lib/batches.api';
import { deleteTest } from '../../lib/tests.api';
import { ROUTES } from '../../routes';
import { PageHeader } from '../../components/ui/PageHeader';
import { Icon } from '../../components/ui/Icon';
import { EmptyState, LoadingState } from '../../components/ui/EmptyState';
import { AssignStudentForm, StudentsTable } from '../../components/teacher/StudentRoster';
import { TestRow } from './TestListPage';

type Tab = 'students' | 'tests';

export default function BatchDetailPage() {
  const { batchId = '' } = useParams<{ batchId: string }>();
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'tests' ? 'tests' : 'students';
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const qc = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ['batch', batchId],
    queryFn: () => getBatch(batchId),
    enabled: !!batchId,
  });

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ['batch', batchId] });
    void qc.invalidateQueries({ queryKey: ['batches'] });
  };

  const removeTest = useMutation({
    mutationFn: deleteTest,
    onSuccess: () => {
      void refresh();
      void qc.invalidateQueries({ queryKey: ['tests'] });
    },
  });

  if (isLoading) return <LoadingState label="Loading batch" />;
  if (error || !data) return <div className="notice notice-error">Couldn’t load this batch. Please refresh.</div>;

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: 'students', label: 'Students', count: data.students.length },
    { key: 'tests', label: 'Tests', count: data.tests.length },
  ];

  const newTest = (
    <Link to={ROUTES.TEACHER_BATCH_TEST_NEW(batchId)} className="btn btn-primary">
      <Icon name="plus" size={16} /> New test
    </Link>
  );

  return (
    <div>
      <PageHeader
        back={{ to: ROUTES.TEACHER_BATCHES, label: 'Batches' }}
        title={data.name}
        subtitle={`${data.students.length} student${data.students.length === 1 ? '' : 's'} · ${data.tests.length} test${data.tests.length === 1 ? '' : 's'}`}
        actions={newTest}
      />

      <div role="tablist" aria-label="Batch sections" className="mb-5 flex gap-1 overflow-x-auto border-b border-ink-100 dark:border-ink-800">
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            id={`tab-${t.key}`}
            aria-selected={tab === t.key}
            aria-controls={`panel-${t.key}`}
            onClick={() => setParams(t.key === 'students' ? {} : { tab: t.key }, { replace: true })}
            className={[
              '-mb-px flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 py-2.5 text-sm font-semibold transition-colors sm:gap-2 sm:px-3',
              tab === t.key
                ? 'border-brand-700 text-ink-900 dark:border-brand-400 dark:text-white'
                : 'border-transparent text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-200',
            ].join(' ')}
          >
            {t.label}
            <span className="tabular rounded-md bg-ink-100 px-1.5 py-0.5 text-[11px] font-semibold text-ink-600 dark:bg-ink-800 dark:text-ink-300">
              {t.count}
            </span>
          </button>
        ))}
      </div>

      {tab === 'students' ? (
        <div role="tabpanel" id="panel-students" aria-labelledby="tab-students" className="space-y-5">
          <AssignStudentForm
            assign={async (username) => {
              const added = await addStudentToBatch(batchId, username);
              await refresh();
              return added;
            }}
            onAdded={setHighlightId}
            hint={
              <>
                Only students already in your school can be added. New student?{' '}
                <Link to={ROUTES.TEACHER_STUDENTS} className="font-medium text-brand-700 hover:underline dark:text-brand-400">
                  Add them in School management
                </Link>{' '}
                first.
              </>
            }
          />

          {data.students.length === 0 ? (
            <EmptyState icon="users" title="No students in this batch" body="Add students from your school by their username above." />
          ) : (
            <StudentsTable
              students={data.students}
              highlightId={highlightId}
              remove={async (studentId) => {
                await removeStudentFromBatch(batchId, studentId);
                await refresh();
              }}
              confirmText={(s) => `Remove ${s.fullName} (@${s.username}) from ${data.name}? They stay in your school.`}
              removeLabel={(s) => `Remove ${s.fullName} from batch`}
            />
          )}
        </div>
      ) : (
        <div role="tabpanel" id="panel-tests" aria-labelledby="tab-tests">
          {data.tests.length === 0 ? (
            <EmptyState icon="clipboard" title="No tests in this batch" body="Create a test and schedule it for this batch." action={newTest} />
          ) : (
            <ul className="card divide-y divide-ink-100 overflow-hidden dark:divide-ink-800">
              {data.tests.map((t) => (
                <TestRow
                  key={t.id}
                  test={t}
                  hideBatch
                  onDelete={(id) => {
                    if (window.confirm('Delete this draft test? This cannot be undone.')) removeTest.mutate(id);
                  }}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
