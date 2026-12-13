import { describe, it, expect } from 'vitest';
import { toSchoolSlug, buildTeacherUsername } from '../modules/organisations/school-handle';

describe('toSchoolSlug', () => {
  it('lowercases and drops spaces and punctuation', () => {
    expect(toSchoolSlug('Scientia')).toBe('scientia');
    expect(toSchoolSlug('Delhi Public School')).toBe('delhipublicschool');
    expect(toSchoolSlug("St. Xavier's High-School #2")).toBe('stxaviershighschool2');
  });

  it('drops non-ASCII letters (matches the SQL backfill)', () => {
    expect(toSchoolSlug('Vidyā Bhavan')).toBe('vidybhavan');
  });

  it('gives look-alike names the same slug, so the DB refuses the second', () => {
    expect(toSchoolSlug("St. Xavier's")).toBe(toSchoolSlug('St Xaviers'));
  });
});

describe('buildTeacherUsername', () => {
  it('joins the lowercased handle and the school slug with @', () => {
    expect(buildTeacherUsername('Raj', 'scientia')).toBe('raj@scientia');
    expect(buildTeacherUsername(' priya_rao ', 'delhipublicschool')).toBe('priya_rao@delhipublicschool');
  });
});
