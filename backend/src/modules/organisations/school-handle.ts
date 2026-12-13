// Naming rules that tie a teacher's login ID to their school.
//
//   school "Delhi Public School"  ->  slug "delhipublicschool"
//   teacher handle "Priya_Rao"    ->  username "priya_rao@delhipublicschool"
//
// The server is the only place these are computed: the client sends the
// handle and the school id, never a finished username, so nobody can sign
// up under a school suffix they did not pick.

// Strip everything but ASCII letters/digits, then lowercase. The order
// matters: it must stay identical to the SQL backfill in migration
// 20261213120000_add_school_handles.
export function toSchoolSlug(name: string): string {
  return name.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
}

export function buildTeacherUsername(handle: string, schoolSlug: string): string {
  return `${handle.trim().toLowerCase()}@${schoolSlug}`;
}
