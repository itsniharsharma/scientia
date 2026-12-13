/**
 * Scores and closes attempts left IN_PROGRESS for tests whose window has ended
 * — e.g. after the Dec 2026 submit outage, when every Submit returned 500.
 *
 *   npx tsx --env-file ../.env scripts/recover-stuck-attempts.ts <testId> [<testId> ...] [--write]
 *
 * Without --write nothing is saved: the scores are computed and printed.
 * Attempts are closed as SUBMITTED (the students did press Submit; the server
 * failed them), with submittedAt = the student's last saved answer, capped at
 * the window end.
 */
import { prisma } from '../src/lib/prisma';
import { invalidate, CACHE_KEYS } from '../src/shared/cache';
import { scoreResponse } from '../src/modules/attempts/score.service';
import { finalizeAttempt } from '../src/modules/attempts/attempts.service';
import type { CorrectAnswerSnapshot, SelectedAnswer } from '@scientia/types';

async function main() {
  const args = process.argv.slice(2);
  const write = args.includes('--write');
  const testIds = args.filter((a) => !a.startsWith('--'));
  if (testIds.length === 0) throw new Error('Give at least one test id');

  for (const testId of testIds) {
    const test = await prisma.test.findUniqueOrThrow({
      where: { id: testId },
      select: { name: true, scheduledAt: true, durationMinutes: true },
    });
    const endMs = test.scheduledAt.getTime() + test.durationMinutes * 60 * 1000;
    if (Date.now() < endMs) {
      console.log(`\n${test.name}: window still open, skipped`);
      continue;
    }
    const attempts = await prisma.attempt.findMany({
      where: { testId, status: 'IN_PROGRESS' },
      include: { student: { select: { username: true } } },
      orderBy: { startedAt: 'asc' },
    });
    console.log(`\n${test.name} — ${attempts.length} stuck attempt(s)`);

    const rows: { user: string; score: number; c: number; w: number; u: number }[] = [];
    for (const a of attempts) {
      const responses = await prisma.response.findMany({
        where: { attemptId: a.id },
        include: { testQuestion: { select: { questionType: true, correctAnswerJson: true } } },
      });
      let score = 0, c = 0, w = 0, u = 0;
      let lastAnswered = 0;
      for (const r of responses) {
        const res = scoreResponse(
          r.testQuestion.questionType as 'SINGLE_CHOICE' | 'MULTI_CHOICE' | 'INTEGER',
          r.selectedAnswerJson as SelectedAnswer | null,
          r.testQuestion.correctAnswerJson as unknown as CorrectAnswerSnapshot,
        );
        score += res.points;
        if (res.isCorrect === null) u++;
        else if (res.isCorrect) c++;
        else w++;
        if (r.answeredAt) lastAnswered = Math.max(lastAnswered, r.answeredAt.getTime());
      }
      const submittedAt = new Date(Math.min(lastAnswered || endMs, endMs));

      if (write) {
        const done = await finalizeAttempt(a.id, 'SUBMITTED', submittedAt);
        if (!done) { console.log(`  ${a.student.username}: already closed by someone else`); continue; }
        if (done.score !== score) throw new Error(`score mismatch for ${a.id}: ${done.score} vs ${score}`);
        await invalidate(CACHE_KEYS.studentDashboard(a.studentId));
      }
      rows.push({ user: a.student.username, score, c, w, u });
    }
    if (write) await invalidate(CACHE_KEYS.analytics(testId));

    rows.sort((x, y) => y.score - x.score);
    rows.forEach((r, i) =>
      console.log(`  #${i + 1} ${r.user.padEnd(20)} ${String(r.score).padStart(4)}  (✓${r.c} ✗${r.w} –${r.u})`),
    );
  }
  console.log(write ? '\nSaved.' : '\nDry run — nothing saved. Re-run with --write.');
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
