# Operational Runbook

## Deployment

### Prerequisites
All required environment variables must be set (see [Architecture.md](Architecture.md)):

```bash
# Verify nothing is missing before deploying
node -e "
const required = [
  'DATABASE_URL','JWT_SECRET',
  'CLOUDINARY_CLOUD_NAME','CLOUDINARY_API_KEY','CLOUDINARY_API_SECRET',
  'TELEGRAM_BOT_TOKEN','TELEGRAM_WEBHOOK_SECRET','TELEGRAM_ALLOWED_USER_IDS'
];
const missing = required.filter(k => !process.env[k]);
if (missing.length) { console.error('MISSING:', missing); process.exit(1); }
console.log('All required env vars present');
"
```

### Register Telegram Webhook
Run once after deployment or when the backend URL changes:

```bash
curl -X POST "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://YOUR_BACKEND_URL/telegram/webhook",
    "secret_token": "'"${TELEGRAM_WEBHOOK_SECRET}"'",
    "allowed_updates": ["message", "callback_query"]
  }'
```

Verify:
```bash
curl "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getWebhookInfo"
```

---

## Health Checks

### Basic health (CI / load-balancer probe)
```
GET /health
```
Returns 200 when database is reachable; 503 when degraded.

```json
{
  "status": "healthy",
  "timestamp": "2026-07-09T09:00:00.000Z",
  "services": {
    "database":  { "status": "ok", "latencyMs": 5 },
    "redis":     { "status": "ok", "latencyMs": 2 },
    "cloudinary":{ "status": "configured" },
    "telegram":  { "status": "ok", "botUsername": "ScientiaBotName" }
  }
}
```

### Upload status dashboard
```
GET /internal/upload-status
```
Returns in-process counters (since last restart) plus live DB orphan/today counts.

---

## Keeping the Backend Warm (Render free tier)

Render hibernates a free web service after 15 minutes without inbound traffic;
waking it takes ~55 s, sometimes over 2 minutes. While asleep, requests through
the Vercel `/api` proxy get an instant `429` with `x-render-routing:
hibernate-rate-limited`. Four independent layers keep users from ever seeing that:

| Layer | Where | What it does |
|---|---|---|
| Self-ping (primary) | `backend/src/lib/keep-warm.ts` | Every ~5 min (±20% jitter) the backend requests its own public `/health`. Re-enters through Render's edge, so it resets the idle timer. Retries after 30 s / 60 s / 120 s on failure. Uses `RENDER_EXTERNAL_URL` (set by Render); `KEEP_WARM_URL` overrides it, `KEEP_WARM=off` disables it. |
| Watchdog | `.github/workflows/keep-backend-warm.yml` → `scripts/keep-warm.mjs` | Wakes a sleeping backend, riding out the 429 and slow cold starts (7-minute deadline), then checks the Vercel `/api` path. Fails the run (GitHub emails the owner) if the backend can't be made healthy. GitHub fires scheduled runs irregularly (observed every 4–9 h), so this is a backstop, not the heartbeat. |
| Visitor wake | `apps/website/src/main.tsx` → `lib/backend-wake.ts` | Every page load pings the backend directly from the visitor's own IP, which Render does not rate-limit. |
| Request retry | `apps/website/src/lib/axios.ts` | A GET refused because the backend is asleep waits for it to wake and is retried (twice at most). Writes are never retried there. |

**Run the watchdog by hand:** `node scripts/keep-warm.mjs` (exit 0 = healthy).
`--watch 5` keeps it running and pinging every ~5 min from any always-on machine.
Tests: `node --test scripts/keep-warm.test.mjs`.

**Signs the self-ping isn't working:** a watchdog run with the warning *"Backend
was asleep"*, or `keep_warm.ping_failed` in the Render logs. `keep_warm.started`
must appear after every deploy.

**Limits of the free tier:** one always-on service uses ~744 of the 750 free
instance hours a month. A second free service in the same Render workspace would
exhaust them and Render would suspend both until the month ends. For a hard
guarantee, a paid instance never sleeps at all.

---

## Monitoring Alerts

Set up alerts on these log patterns (Render log drain → your monitoring service):

| Log Message                    | Severity | Action                                     |
|-------------------------------|----------|--------------------------------------------|
| `UPLOAD_FAILED`               | Warning  | Track failure rate; investigate if >5%     |
| `ROLLBACK_FAILED_ORPHANED`    | Error    | Run `/cleanup` in Telegram immediately     |
| `TELEGRAM_CLOUDINARY_RETRY`   | Info     | Cloudinary transient error; watch frequency|
| `SESSION_WRITE_ERROR`         | Warning  | Redis degraded; session not persisted       |
| `Slow query detected`         | Warning  | DB query >1 s; check indexes               |
| `keep_warm.ping_failed`       | Warning  | Self-ping failing; backend may hibernate — see *Keeping the Backend Warm* |

---

## Incident Response

### Database unreachable
1. Check `/health` — database status will be `error`
2. Check Supabase status page
3. If connection pool exhausted: restart backend on Render (drains connections)
4. In-flight uploads will fail with `UploadDatabaseError`; teachers will see "Question save failed"

### Cloudinary errors
1. Check Cloudinary dashboard for quota / API errors
2. ORPHANED jobs accumulate — run `/cleanup` in Telegram once Cloudinary recovers
3. Teachers can retry uploads immediately (rollback ensures no duplicate assets)

### Redis unavailable
1. Session dedup, rate limiting, and dedup are disabled — uploads continue working
2. Each user gets a fresh in-memory session (no cross-restart persistence)
3. Restore Upstash token — sessions resume from Redis on next request

### Telegram webhook failing
1. Check `/health` — telegram status will be `error`
2. Verify `TELEGRAM_BOT_TOKEN` is correct: `curl https://api.telegram.org/bot{TOKEN}/getMe`
3. Re-register webhook with correct URL (see Deployment section)
4. Check `X-Telegram-Bot-Api-Secret-Token` header matches `TELEGRAM_WEBHOOK_SECRET`

---

## Orphan Cleanup

Orphaned jobs have a Cloudinary asset that was not rolled back. Clean them up:

**Via Telegram** (immediate):
Send `/cleanup` to the bot. Output shows found / resolved / failed counts.

**Via API** (if Telegram is down):
```bash
# Run from server — requires DB + Cloudinary access
node -e "
const { runCleanup } = require('./dist/teleService/jobs/cleanup');
runCleanup().then(r => console.log(r)).catch(console.error);
"
```

---

## Uploaded Tests (Papers)

A teacher's own ready-made test, kept exactly as written and independent of
the subject/chapter/topic question bank.

1. **Import** — the question PDF + answer key are transcribed to JSON (format at
   the top of `backend/src/modules/papers/paper-file.ts`), then:
   ```bash
   cd backend
   npx tsx --env-file ../.env scripts/import-paper.ts paper.json --teacher <username>          # check only
   npx tsx --env-file ../.env scripts/import-paper.ts paper.json --teacher <username> --write  # save
   ```
   Picture questions (diagrams, chemical structures, tables) are not
   transcribed at all — not even their answer. They are marked
   `{ "number": 7, "image": true }` and saved as empty numbered slots.
   `--replace` re-imports a corrected file under the same name and keeps
   picture questions already added for the same numbers.
2. **Picture questions** — in Telegram, `/paper` → pick the test → tap the
   question (e.g. Q7 ⏳) → send its photo (whole question, options included) →
   choose the type → type the answer → Save. `/start` returns to
   question-bank uploads.
3. **Schedule** — Generate New Test → *Or use a test you uploaded* → name,
   duration, date → Create. This makes an ordinary DRAFT test (then *Mark as
   Scheduled* as usual). A paper with picture questions still missing cannot
   be picked.

A created test holds its own copy of the questions: changing or re-importing
the paper later does not alter tests already made from it.

---

## Adding a New Teacher

1. Create a Teacher record in the DB with their `telegramUserId`:
```sql
INSERT INTO teachers (id, username, password, "telegramUserId")
VALUES (gen_random_uuid(), 'teacher_username', '<bcrypt_hash>', '<telegram_user_id>');
```

2. Add their Telegram user ID to `TELEGRAM_ALLOWED_USER_IDS` (comma-separated):
```
TELEGRAM_ALLOWED_USER_IDS=6388410726,NEW_USER_ID
```

3. Redeploy / restart the backend for the env var to take effect.

---

## Rate Limit Tuning

Current limit: 20 uploads / 60 seconds per teacher.

To change, update `telegram.rate-limit.ts`:
```typescript
const WINDOW_SECONDS = 60;   // window duration
const MAX_UPLOADS    = 20;   // max per window
```

Rate limit keys are `rl:tg:upload:{teacherId}` in Redis.

---

## Troubleshooting

### Teacher receives "Upload data incomplete"
- Session may have expired (30-min inactivity TTL)
- Teacher should send `/start` to reset and re-select topic

### Teacher receives "Duplicate Image Detected" unexpectedly
- The 24-hour dedup TTL may be causing false positives if the teacher legitimately re-photographs the same page
- Teacher should press "Upload Anyway"
- TTL can be adjusted in `telegram.session.ts: DEDUP_TTL_SECONDS`

### Upload stuck at "Compressing · Uploading · Saving..."
- Likely a Cloudinary or DB timeout
- The pipeline will error after the provider's own timeout
- Teacher will receive an appropriate error message and can retry

### Questions not appearing in student tests
- Check `QuestionStatus` — new questions default to `DRAFT`
- Run: `UPDATE questions SET status = 'PUBLISHED' WHERE status = 'DRAFT';`
- Or add a publish step to the upload pipeline (future enhancement)
