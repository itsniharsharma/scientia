import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getMyOrganisations,
  listOrganisationStudents,
  assignStudentToOrganisation,
  removeStudentFromOrganisation,
  updateOrganisationStudent,
} from '../../lib/organisations.api';
import { getApiErrorMessage } from '../../lib/api-error';
import { PageHeader } from '../../components/ui/PageHeader';
import { AssignStudentForm, StudentsTable } from '../../components/teacher/StudentRoster';
import { EmptyState, LoadingState } from '../../components/ui/EmptyState';

export default function OrganisationPage() {
  const [selectedOrgId, setSelectedOrgId] = useState('');
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const qc = useQueryClient();

  const { data: organisations = [], isLoading: loadingOrgs } = useQuery({
    queryKey: ['my-organisations'],
    queryFn: getMyOrganisations,
  });

  const activeOrgId = selectedOrgId || organisations[0]?.organisationId || '';
  const activeOrg = organisations.find((o) => o.organisationId === activeOrgId);

  const { data: students = [], isLoading: loadingStudents, error } = useQuery({
    queryKey: ['organisation-students', activeOrgId],
    queryFn: () => listOrganisationStudents(activeOrgId),
    enabled: !!activeOrgId,
  });

  if (loadingOrgs) return <LoadingState label="Loading" />;

  if (organisations.length === 0) {
    return (
      <>
        <PageHeader title="School management" />
        <EmptyState icon="building" title="You’re not in a school yet" body="Ask your school admin to add you." />
      </>
    );
  }

  return (
    <div>
      <PageHeader
        title="School management"
        subtitle={
          activeOrg && (
            <>
              {loadingStudents ? 'Loading…' : `${students.length} student${students.length === 1 ? '' : 's'}`} in{' '}
              {activeOrg.organisationName}
            </>
          )
        }
        actions={
          organisations.length > 1 && (
            <select
              aria-label="School"
              value={activeOrgId}
              onChange={(e) => {
                setSelectedOrgId(e.target.value);
                setHighlightId(null);
              }}
              className="input w-auto max-w-[44vw] sm:min-w-[200px] sm:max-w-none"
            >
              {organisations.map((org) => (
                <option key={org.organisationId} value={org.organisationId}>
                  {org.organisationName}
                </option>
              ))}
            </select>
          )
        }
      />

      <div className="space-y-5">
        <AssignStudentForm
          assign={async (username) => {
            const added = await assignStudentToOrganisation(activeOrgId, username);
            await qc.invalidateQueries({ queryKey: ['organisation-students', activeOrgId] });
            return added;
          }}
          onAdded={setHighlightId}
          hint="Students find their username on their Profile page."
        />

        {loadingStudents ? (
          <LoadingState label="Loading students" />
        ) : error ? (
          <div className="notice notice-error">{getApiErrorMessage(error, 'Couldn’t load students.')}</div>
        ) : students.length === 0 ? (
          <EmptyState
            icon="users"
            title="No students yet"
            body="Add your first student by their username above."
          />
        ) : (
          <StudentsTable
            students={students.map((s) => ({ ...s, joinedAt: s.createdAt }))}
            highlightId={highlightId}
            remove={async (studentId) => {
              await removeStudentFromOrganisation(activeOrgId, studentId);
              await qc.invalidateQueries({ queryKey: ['organisation-students', activeOrgId] });
              void qc.invalidateQueries({ queryKey: ['batch'] });
              void qc.invalidateQueries({ queryKey: ['batches'] });
            }}
            edit={async (studentId, data) => {
              await updateOrganisationStudent(activeOrgId, studentId, data);
              await qc.invalidateQueries({ queryKey: ['organisation-students', activeOrgId] });
              void qc.invalidateQueries({ queryKey: ['batch'] });
            }}
            confirmText={(s) =>
              `Remove ${s.fullName} (@${s.username}) from your school? They will also leave this school's batches. Past results are kept.`
            }
            removeLabel={(s) => `Remove ${s.fullName} from school`}
          />
        )}
      </div>
    </div>
  );
}
