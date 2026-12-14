import { api } from './axios';
import type {
  InstituteDirectoryEntryDto,
  OrganisationDto,
  OrganisationMembershipDto,
  StudentOrganisationDto,
} from '../types/organisation';

/** Public directory of every institute (no login needed). */
export async function listInstituteDirectory(): Promise<InstituteDirectoryEntryDto[]> {
  const res = await api.get('/organisations/directory');
  return res.data;
}

// Public — populates the teacher-signup dropdown and the organisation
// registration confirmation. No authentication required.
export async function listOrganisations(): Promise<OrganisationDto[]> {
  const res = await api.get('/organisations');
  return res.data;
}

export async function registerOrganisation(name: string): Promise<OrganisationDto> {
  const res = await api.post('/organisations/register', { name });
  return res.data;
}

// Teacher-authenticated
export async function getMyOrganisations(): Promise<OrganisationMembershipDto[]> {
  const res = await api.get('/organisations/mine');
  return res.data;
}

export async function listOrganisationStudents(organisationId: string): Promise<StudentOrganisationDto[]> {
  const res = await api.get(`/organisations/${organisationId}/students`);
  return res.data;
}

export async function assignStudentToOrganisation(
  organisationId: string,
  username: string,
): Promise<StudentOrganisationDto> {
  const res = await api.post(`/organisations/${organisationId}/students`, { username });
  return res.data;
}

export async function removeStudentFromOrganisation(organisationId: string, studentId: string): Promise<void> {
  await api.delete(`/organisations/${organisationId}/students/${studentId}`);
}

export interface StudentRecordInput {
  fullName: string;
  phone: string;
  email: string | null;
}

export async function updateOrganisationStudent(
  organisationId: string,
  studentId: string,
  data: StudentRecordInput,
): Promise<StudentOrganisationDto> {
  const res = await api.patch(`/organisations/${organisationId}/students/${studentId}`, data);
  return res.data;
}

// Student-authenticated — read only, always the caller's own assignments.
export async function getMyStudentOrganisations(): Promise<OrganisationMembershipDto[]> {
  const res = await api.get('/student/organisations');
  return res.data;
}
