import { useQuery } from '@tanstack/react-query';
import { useParams, Link } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LabelList,
  Cell,
} from 'recharts';
import { getTestAnalytics } from '../../lib/tests.api';
import { ROUTES } from '../../routes';
import { useThemeStore } from '../../store/theme.store';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon } from '../../components/ui/Icon';
import type {
  IntegritySummaryDto,
  TestAnalyticsStudentDto,
} from '../../types/test';

// ─── Integrity flags ──────────────────────────────────────────────────────────

const FLAG = '⚑';

const NO_INCIDENTS: IntegritySummaryDto = {
  flagged: false,
  tabSwitches: 0,
  pageExits: 0,
  focusLosses: 0,
  screenshotAttempts: 0,
  timeAwaySeconds: 0,
  incidents: [],
};

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s === 0 ? `${m}m` : `${m}m ${s}s`;
}

// e.g. ["2 tab/app switches", "1 screenshot key"]
function integrityBreakdown(i: IntegritySummaryDto): string[] {
  const parts: [number, string, string][] = [
    [i.tabSwitches, 'tab/app switch', 'tab/app switches'],
    [i.pageExits, 'page exit', 'page exits'],
    [i.focusLosses, 'focus loss', 'focus losses'],
    [i.screenshotAttempts, 'screenshot key', 'screenshot keys'],
  ];
  return parts.filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
}

type ChartDatum = TestAnalyticsStudentDto & { flagMark: string };

interface TooltipColors {
  tooltipBg: string;
  tooltipBorder: string;
  tooltipText: string;
  flag: string;
}

function ScoreTooltip({
  active,
  payload,
  colors,
}: {
  active?: boolean;
  payload?: { payload: ChartDatum }[];
  colors: TooltipColors;
}) {
  const d = payload?.[0]?.payload;
  if (!active || !d) return null;
  const { integrity } = d;
  return (
    <div
      style={{
        border: `1px solid ${colors.tooltipBorder}`,
        borderRadius: '10px',
        fontSize: '13px',
        padding: '8px 12px',
        boxShadow: '0 1px 4px rgba(0,0,0,0.08)',
        background: colors.tooltipBg,
        color: colors.tooltipText,
        maxWidth: 260,
      }}
    >
      <p style={{ fontWeight: 600 }}>{d.username}</p>
      <p>Score: {d.score}</p>
      {integrity.flagged && (
        <div style={{ color: colors.flag, marginTop: 4 }}>
          <p style={{ fontWeight: 600 }}>{FLAG} Flagged</p>
          {integrityBreakdown(integrity).map((line) => (
            <p key={line}>{line}</p>
          ))}
          {integrity.timeAwaySeconds > 0 && <p>Time away: {formatDuration(integrity.timeAwaySeconds)}</p>}
        </div>
      )}
    </div>
  );
}

// ─── Stat card ────────────────────────────────────────────────────────────────

function StatCard({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string | number;
  accent?: boolean;
}) {
  return (
    <div className="card min-w-0 px-4 py-4 sm:px-5">
      <p className="truncate text-xs font-medium text-ink-500 sm:text-[13px] dark:text-ink-400">{label}</p>
      <p className={`tabular mt-1.5 font-display text-[22px] font-bold tracking-tight sm:text-[28px] ${accent ? 'text-brand-700 dark:text-brand-400' : 'text-ink-900 dark:text-white'}`}>
        {value}
      </p>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export function TestAnalyticsPage() {
  const { testId } = useParams<{ testId: string }>();
  const isDark = useThemeStore((s) => s.theme === 'dark');

  const { data, isLoading, error } = useQuery({
    queryKey: ['test-analytics', testId],
    queryFn: () => getTestAnalytics(testId!),
    enabled: !!testId,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-ink-400 text-sm dark:text-ink-500">
        Loading analytics...
      </div>
    );
  }

  if (error) {
    const raw = (error as { response?: { data?: { error?: unknown } } })?.response?.data?.error;
    const msg = typeof raw === 'string' ? raw : 'Could not load analytics.';
    return (
      <div className="notice notice-error">
        {msg}
      </div>
    );
  }

  if (!data) return null;

  const { test, summary } = data;
  // Analytics cached before integrity tracking shipped have no `integrity`.
  const students: ChartDatum[] = data.students.map((s) => {
    const integrity = s.integrity ?? NO_INCIDENTS;
    return { ...s, integrity, flagMark: integrity.flagged ? FLAG : '' };
  });
  const hasSubmissions = students.length > 0;
  const flaggedStudents = students.filter((s) => s.integrity.flagged);
  const flaggedNames = new Set(flaggedStudents.map((s) => s.username));
  const inProgress = data.inProgress ?? [];

  // recharts renders via inline SVG attributes, not Tailwind classes — these
  // need to switch by hand based on the current theme.
  const chartColors = isDark
    ? { grid: '#1F2937', axisLine: '#374151', tick: '#9CA3AF', tooltipBg: '#111827', tooltipBorder: '#374151', tooltipText: '#F3F4F6', bar: '#3DBB8A', label: '#F5F7FA', cursor: '#1F2937', flag: '#f87171' }
    : { grid: '#EEF1F5', axisLine: '#E3E7ED', tick: '#6B7280', tooltipBg: '#ffffff', tooltipBorder: '#e2e8f0', tooltipText: '#0f172a', bar: '#0C8C5F', label: '#111827', cursor: '#f8fafc', flag: '#dc2626' };

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ to: ROUTES.TEACHER_TESTS, label: 'Tests' }}
        eyebrow="Analytics"
        title={test.name}
        subtitle={
          <>
            {hasSubmissions
              ? `${students.length} submission${students.length === 1 ? '' : 's'}`
              : 'No submissions yet'}
            {inProgress.length > 0 && ` · ${inProgress.length} writing now`}
            {flaggedStudents.length > 0 && (
              <span className="text-red-600 dark:text-red-400">
                {' · '}
                {flaggedStudents.length} flagged
              </span>
            )}
          </>
        }
        actions={
          <Link to={ROUTES.TEACHER_TEST_REVIEW(test.id)} className="btn btn-secondary">
            <Icon name="eye" size={16} />
            <span className="sm:hidden">Review</span>
            <span className="hidden sm:inline">Review answers</span>
          </Link>
        }
      />

      {/* Summary cards */}
      <div className="stat-row -mt-2">
        <StatCard
          label="Highest"
          value={summary.highestScore !== null ? summary.highestScore : '—'}
          accent
        />
        <StatCard
          label="Average"
          value={summary.averageScore !== null ? summary.averageScore : '—'}
        />
        <StatCard
          label="Lowest"
          value={summary.lowestScore !== null ? summary.lowestScore : '—'}
        />
      </div>

      {/* Bar chart */}
      <div className="card p-5 sm:p-6">
        <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="section-title">Scores by student</h2>
          {flaggedStudents.length > 0 && (
            <p className="text-xs text-red-600 dark:text-red-400">
              {FLAG} Flagged — switched tab or app, left the exam window or pressed a screenshot key
            </p>
          )}
        </div>

        {!hasSubmissions ? (
          <EmptyState compact icon="chart" title="No submissions yet" body="Scores show here as students submit." />
        ) : (
          <ResponsiveContainer width="100%" height={320}>
            <BarChart
              data={students}
              margin={{ top: 24, right: 16, left: 0, bottom: 40 }}
              barCategoryGap="30%"
            >
              <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} vertical={false} />
              <XAxis
                dataKey="username"
                tick={{ fontSize: 12, fill: chartColors.tick }}
                angle={-35}
                textAnchor="end"
                interval={0}
                tickFormatter={(name: string) => (flaggedNames.has(name) ? `${FLAG} ${name}` : name)}
                tickLine={false}
                axisLine={{ stroke: chartColors.axisLine }}
              />
              <YAxis
                tick={{ fontSize: 12, fill: chartColors.tick }}
                tickLine={false}
                axisLine={false}
                width={36}
              />
              <Tooltip
                cursor={{ fill: chartColors.cursor }}
                content={<ScoreTooltip colors={chartColors} />}
              />
              <Bar dataKey="score" fill={chartColors.bar} radius={[4, 4, 0, 0]}>
                {students.map((s) => (
                  <Cell key={s.username} fill={s.integrity.flagged ? chartColors.flag : chartColors.bar} />
                ))}
                <LabelList dataKey="score" position="top" style={{ fontSize: 12, fill: chartColors.label, fontWeight: 600 }} />
                <LabelList dataKey="flagMark" position="top" offset={22} style={{ fontSize: 15, fill: chartColors.flag, fontWeight: 700 }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

    </div>
  );
}
