/**
 * Imports an uploaded paper (question PDF + answer key, transcribed to JSON —
 * format in src/modules/papers/paper-file.ts) for one teacher.
 *
 *   npx tsx --env-file ../.env scripts/import-paper.ts <paper.json> --teacher <username>
 *         [--write] [--replace]
 *
 * Without --write nothing is saved: the file is checked and a summary printed.
 * --replace overwrites a paper of the same name, keeping picture questions
 * already filled from Telegram for the same question numbers. Tests already created from the
 * old version are unaffected (they hold their own copy).
 *
 * Picture questions ("image": true) are saved as empty numbered slots — no
 * type, no answer — and filled entirely from Telegram with /paper.
 */
import { readFileSync } from 'fs';
import { prisma } from '../src/lib/prisma';
import { parsePaperFile, PaperFileError, type ParsedQuestion } from '../src/modules/papers/paper-file';
import { importPaper } from '../src/modules/papers/papers.service';

const LETTERS = 'ABCDEF';

function usage(message?: string): never {
  if (message) console.error(`error: ${message}\n`);
  console.error('usage: import-paper.ts <paper.json> --teacher <username> [--write] [--replace]');
  process.exit(2);
}

function parseArgs(argv: string[]) {
  const args = { file: '', teacher: '', write: false, replace: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--teacher') args.teacher = argv[++i] ?? usage('--teacher needs a username');
    else if (a === '--write') args.write = true;
    else if (a === '--replace') args.replace = true;
    else if (a.startsWith('--')) usage(`unknown option ${a}`);
    else if (!args.file) args.file = a;
    else usage(`unexpected argument ${a}`);
  }
  if (!args.file) usage('missing <paper.json>');
  if (!args.teacher) usage('missing --teacher');
  return args;
}

function describe(q: ParsedQuestion): string {
  const n = `Q${String(q.number).padEnd(3)}`;
  if (q.imageRequired) return `  ${n} [picture question — added from Telegram]`;
  const type = { SINGLE_CHOICE: 'single', MULTI_CHOICE: 'multi', INTEGER: 'integer' }[q.questionType];
  const answer = Array.isArray(q.answer) ? q.answer.map((i) => LETTERS[i]).join('') : String(q.answer);
  const body = (q.questionText ?? q.latexContent ?? '').replace(/\s+/g, ' ');
  return `  ${n} ${type.padEnd(7)} ans ${answer.padEnd(4)} ${body.slice(0, 70)}${body.length > 70 ? '…' : ''}`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  let paper;
  try {
    paper = parsePaperFile(JSON.parse(readFileSync(args.file, 'utf8')));
  } catch (err) {
    console.error(err instanceof PaperFileError ? err.message : `Could not read ${args.file}: ${(err as Error).message}`);
    process.exit(1);
  }

  const teacher = await prisma.teacher.findUnique({ where: { username: args.teacher }, select: { id: true, username: true } });
  if (!teacher) throw new Error(`No teacher with username "${args.teacher}"`);

  const subjects = await prisma.subject.findMany({ select: { id: true, name: true } });
  const subject = subjects.find((s) => s.name.toLowerCase() === paper.subject.toLowerCase());
  if (!subject) {
    throw new Error(`No subject named "${paper.subject}". Subjects: ${subjects.map((s) => s.name).join(', ')}`);
  }

  const images = paper.questions.filter((q) => q.imageRequired).map((q) => q.number);
  console.log(`"${paper.name}" — ${subject.name}, ${paper.questions.length} questions, for ${teacher.username}`);
  console.log(paper.questions.map(describe).join('\n'));
  console.log(images.length ? `Picture questions (add from Telegram with /paper): ${images.map((n) => `Q${n}`).join(', ')}` : 'No picture questions.');

  if (!args.write) {
    console.log('\nChecked only — nothing saved. Re-run with --write to import.');
    return;
  }

  const result = await importPaper({ teacherId: teacher.id, subjectId: subject.id, paper, replace: args.replace });
  console.log(`\n${result.replaced ? 'Replaced' : 'Imported'} paper ${result.paperId}.`);
  if (result.keptPictures.length) console.log(`Kept picture questions already added: ${result.keptPictures.map((n) => `Q${n}`).join(', ')}.`);
  if (result.pendingPictures.length) console.log(`Add from Telegram (/paper): ${result.pendingPictures.map((n) => `Q${n}`).join(', ')}.`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
