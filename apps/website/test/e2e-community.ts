/**
 * E2E: global student accounts + Join Community, in a real browser.
 *
 * Runs against a fully LOCAL stack — never production:
 *   - backend on http://localhost:4100 against a local Postgres
 *   - website dev server on http://localhost:5199 (VITE_API_URL=http://localhost:4100)
 *   - a fixture JSON (two institutes, a teacher, batch and upcoming test each)
 *     whose path is passed as the first argument.
 *
 * Usage: npx tsx test/e2e-community.ts <fixture.json> [screenshotDir]
 */
import { readFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { chromium, type Page } from '@playwright/test';

type Institute = {
  key: string; name: string; slug: string; id: string;
  teacher: { username: string; password: string };
  batch: { id: string; name: string };
  test: { id: string; name: string };
};
type Fixture = { student: { username: string; password: string }; institutes: Institute[] };

const WEB = 'http://localhost:5199';
const API = 'http://localhost:4100';
const fixture: Fixture = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const shots = process.argv[3];
if (shots) mkdirSync(shots, { recursive: true });
const [MTS, ABC] = fixture.institutes;
const { student } = fixture;

let failures = 0;
function check(label: string, pass: boolean, detail?: string) {
  console.log(`  ${pass ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!pass) failures++;
}
async function shot(page: Page, name: string) {
  if (shots) await page.screenshot({ path: join(shots, `${name}.png`), fullPage: true });
}

// Teacher actions go straight to the API: this test is about the student UI.
async function teacherAddsStudent(inst: Institute): Promise<number> {
  const login = await fetch(`${API}/auth/teacher/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(inst.teacher),
  });
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];
  const res = await fetch(`${API}/teacher/batches/${inst.batch.id}/students`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ username: student.username }),
  });
  return res.status;
}

// Lazy routes and queries render a spinner first: wait for a string that must
// be on the loaded page, then read it.
async function mainText(page: Page, mustShow: string) {
  await page.locator('main').getByText(mustShow, { exact: false }).first().waitFor({ timeout: 15_000 }).catch(() => {});
  await page.waitForLoadState('networkidle');
  return page.locator('main').innerText();
}

async function toggle(page: Page, inst: Institute, expectJoinedAfter: boolean) {
  const sw = page.getByRole('switch', { name: new RegExp(`(Join|Leave) ${inst.name}`) });
  await sw.click();
  await page.getByRole('switch', { name: `${expectJoinedAfter ? 'Leave' : 'Join'} ${inst.name}` }).waitFor();
  return (await sw.getAttribute('aria-checked')) === String(expectJoinedAfter);
}

async function run() {
  const browser = await chromium.launch({ headless: true });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 860 } })).newPage();
  const consoleErrors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => consoleErrors.push(e.message));

  console.log('\nPublic');
  await page.goto(WEB);
  await page.getByRole('navigation').getByRole('link', { name: 'Institutes' }).first().click();
  await page.waitForURL('**/institutes');
  const dir = await mainText(page, ABC.name);
  check('navbar "Institutes" opens the public directory', page.url().endsWith('/institutes'));
  check('directory lists both institutes with their @handles',
    [MTS, ABC].every((i) => dir.includes(i.name) && dir.includes(`@${i.slug}`)));
  await shot(page, '01-public-institutes');

  console.log('\nSignup (unchanged: no school asked)');
  await page.goto(`${WEB}/signup`);
  await page.getByText('Student', { exact: true }).click();
  const form = page.locator('form:has(input[name="firstName"])');
  await form.waitFor();
  const formText = await form.innerText();
  check('student signup form has no school/institute field',
    (await form.locator('select, [name="organisationId"]').count()) === 0 && !/\bschool\b|institute/i.test(formText),
    /\bschool\b|institute/i.test(formText) ? formText.replace(/\s+/g, ' ').slice(0, 200) : undefined);
  await form.locator('input[name="firstName"]').fill('E2E');
  await form.locator('input[name="lastName"]').fill('Student');
  await form.locator('input[name="phone"]').fill(`9${Math.floor(100000000 + Math.random() * 900000000)}`);
  await form.locator('input[name="email"]').fill(`${student.username}@example.test`);
  await form.locator('input[name="username"]').fill(student.username);
  await form.locator('input[name="password"]').fill(student.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL('**/student/dashboard');
  check('signup lands on the student dashboard', true);
  await page.waitForTimeout(1500);
  const emptyDash = await page.locator('main').innerText();
  check('a new student sees no institute data', ![MTS, ABC].some((i) => emptyDash.includes(`@${i.slug}`)));

  console.log('\nLogout + login with the same credentials');
  await page.context().clearCookies();
  await page.goto(`${WEB}/student/login`);
  await page.locator('input[name="username"]').fill(student.username);
  await page.locator('input[name="password"]').fill(student.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL('**/student/dashboard');
  check('student logs in with the global account', true);

  console.log('\nJoin Community');
  await page.getByRole('link', { name: 'Join Community' }).click();
  await page.waitForURL('**/student/community');
  await page.getByRole('switch', { name: `Join ${MTS.name}` }).waitFor();
  check('both institutes start as not joined',
    (await page.getByRole('switch', { name: /^Join E2E/ }).count()) >= 2);
  const early = await teacherAddsStudent(MTS);
  check('teacher cannot add a student who has not joined', early !== 201, `status ${early}`);
  check('join MTS', await toggle(page, MTS, true));
  check('join ABC', await toggle(page, ABC, true));
  await shot(page, '02-community-joined-both');
  await page.reload();
  await page.getByRole('switch', { name: `Leave ${MTS.name}` }).waitFor();
  check('joined state survives a reload',
    (await page.getByRole('switch', { name: `Leave ${ABC.name}` }).getAttribute('aria-checked')) === 'true');

  console.log('\nTeachers add the student to their batches');
  check('MTS teacher adds the student', (await teacherAddsStudent(MTS)) === 201);
  check('ABC teacher adds the student', (await teacherAddsStudent(ABC)) === 201);

  console.log('\nMulti-institute dashboard labels');
  const labelled = (text: string, inst: Institute, item: string) => text.includes(`@${inst.slug}`) && text.includes(item);
  await page.getByRole('link', { name: 'Batches' }).click();
  let text = await mainText(page, MTS.batch.name);
  check('Batches shows "@mts / …" and "@abc / …"', labelled(text, MTS, MTS.batch.name) && labelled(text, ABC, ABC.batch.name));
  await shot(page, '03-batches-both');
  await page.getByRole('link', { name: 'Upcoming Tests' }).click();
  text = await mainText(page, MTS.test.name);
  check('Upcoming Tests are prefixed by institute', labelled(text, MTS, MTS.test.name) && labelled(text, ABC, ABC.test.name));
  await shot(page, '04-upcoming-both');
  await page.getByRole('link', { name: 'Dashboard' }).click();
  text = await mainText(page, MTS.test.name);
  check('Dashboard upcoming list is prefixed by institute', labelled(text, MTS, MTS.test.name) && labelled(text, ABC, ABC.test.name));
  await shot(page, '05-dashboard-both');

  console.log('\nUnjoin hides, rejoin restores');
  await page.getByRole('link', { name: 'Join Community' }).click();
  check('leave ABC', await toggle(page, ABC, false));
  await page.getByRole('link', { name: 'Batches' }).click();
  text = await mainText(page, MTS.batch.name);
  check('ABC batch is hidden, MTS batch remains', !text.includes(ABC.batch.name) && text.includes(MTS.batch.name));
  await page.getByRole('link', { name: 'Upcoming Tests' }).click();
  text = await mainText(page, MTS.test.name);
  check('ABC test is hidden, MTS test remains', !text.includes(ABC.test.name) && text.includes(MTS.test.name));
  await page.goto(`${WEB}/student/batches/${ABC.batch.id}`);
  await page.waitForTimeout(3000);
  text = await page.locator('main').innerText();
  check('ABC batch detail is not viewable by URL after leaving', !text.includes(ABC.test.name));
  await shot(page, '06-abc-batch-after-leave');
  await page.goto(`${WEB}/student/community`);
  check('rejoin ABC', await toggle(page, ABC, true));
  await page.getByRole('link', { name: 'Batches' }).click();
  text = await mainText(page, ABC.batch.name);
  check('rejoining restores the ABC batch (membership was never deleted)', labelled(text, ABC, ABC.batch.name));

  const relevantErrors = consoleErrors.filter((e) => !/40[13]|Forbidden|Unauthorized|favicon/i.test(e));
  check('no unexpected console errors', relevantErrors.length === 0, relevantErrors.slice(0, 3).join(' | '));

  await browser.close();
  console.log(`\n${failures === 0 ? 'ALL PASSED' : `${failures} FAILED`}`);
  process.exitCode = failures === 0 ? 0 : 1;
}

run().catch((e) => { console.error(e); process.exitCode = 1; });
