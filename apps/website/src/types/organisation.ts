export interface OrganisationDto {
  id: string;
  name: string;
  /** Suffix of every teacher username in this school: <handle>@<slug>. */
  slug: string;
  createdAt: string;
}

export interface OrganisationMembershipDto {
  organisationId: string;
  organisationName: string;
  organisationSlug: string;
  joinedAt: string;
}

export interface StudentOrganisationDto {
  studentId: string;
  username: string;
  fullName: string;
  phone: string;
  email: string | null;
  organisationId: string;
  organisationName: string;
  /** null when the student joined the institute themselves. */
  assignedByTeacherId: string | null;
  createdAt: string;
}

/** Which institute an item belongs to — attached to every institute-scoped
 * thing a student sees (batches, tests, attempts) so it can be shown as
 * "@slug / name". null only for legacy data created before institutes. */
export interface InstituteRefDto {
  id: string;
  name: string;
  slug: string;
}

/** Public directory entry (Institutes page, Join Community). */
export interface InstituteDirectoryEntryDto extends InstituteRefDto {
  createdAt: string;
  teacherCount: number;
  studentCount: number;
}

/** Directory entry as seen by a logged-in student. */
export interface CommunityInstituteDto extends InstituteDirectoryEntryDto {
  joined: boolean;
  joinedAt: string | null;
}
