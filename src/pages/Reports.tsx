import { Download, Mail, RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button, Card, CardHead, ErrorBox, Input, PageHeader, Select, Spinner, Toast, fmtDate, fmtNum } from '../components/ui';
import { api, errMsg } from '../lib/api';

type ReportType = 'activity' | 'audit' | 'analytics' | 'ads' | 'subscribers' | 'audience';

interface ReportResult {
  ok?: boolean;
  type?: string;
  since?: string;
  count?: number;
  rows?: Array<Record<string, unknown>>;
  clicks?: Array<Record<string, unknown>>;
  ads?: Array<Record<string, unknown>>;
  summary?: { impressions?: number; clicks?: number; ctr?: number; active_ads?: number };
  error?: string;
}

const TYPES: Array<{ id: ReportType; label: string; note: string }> = [
  { id: 'activity', label: 'Activity report', note: 'What the desk published, reviewed and changed' },
  { id: 'audit', label: 'Audit trail', note: 'The same action log, kept for compliance' },
  { id: 'analytics', label: 'Analytics events', note: 'Reads, visits and ad events as they were recorded' },
  { id: 'ads', label: 'Ad performance', note: 'Impressions, clicks and click-through rate' },
  { id: 'subscribers', label: 'Subscribers', note: 'Newsletter sign-ups and their sections' },
  { id: 'audience', label: 'Audience', note: 'Visits and article reads by area, age group and gender' },
];

const PERIODS = [
  { days: 1, label: 'Last 24 hours' },
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 90, label: 'Last 90 days' },
];

const COLUMNS: Record<ReportType, Array<{ key: string; label: string }>> = {
  activity: [
    { key: 'created_at', label: 'When' },
    { key: 'actor', label: 'Who' },
    { key: 'action', label: 'Action' },
    { key: 'summary', label: 'Detail' },
  ],
  audit: [
    { key: 'created_at', label: 'When' },
    { key: 'actor', label: 'Who' },
    { key: 'entity_type', label: 'Item' },
    { key: 'action', label: 'Action' },
    { key: 'summary', label: 'Detail' },
  ],
  analytics: [
    { key: 'created_at', label: 'When' },
    { key: 'kind', label: 'Event' },
    { key: 'article_id', label: 'Story' },
    { key: 'path', label: 'Path' },
  ],
  ads: [
    { key: 'created_at', label: 'When' },
    { key: 'kind', label: 'Event' },
    { key: 'article_id', label: 'Story' },
    { key: 'path', label: 'Path' },
  ],
  audience: [
    { key: 'breakdown', label: 'Breakdown' },
    { key: 'value', label: 'Value' },
    { key: 'visits', label: 'Visits' },
    { key: 'article_reads', label: 'Article reads' },
  ],
  subscribers: [
    { key: 'created_at', label: 'Joined' },
    { key: 'email', label: 'Email' },
    { key: 'display_name', label: 'Name' },
    { key: 'area', label: 'Area' },
    { key: 'age_group', label: 'Age group' },
    { key: 'gender', label: 'Gender' },
    { key: 'sections', label: 'Sections' },
    { key: 'status', label: 'Status' },
    { key: 'source', label: 'Source' },
  ],
};

function cell(value: unknown): string {
  if (value == null || value === '') return '—';
  if (Array.isArray(value)) return value.map((v) => String(v)).join(', ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export default function Reports() {
  const [type, setType] = useState<ReportType>('activity');
  const [days, setDays] = useState(7);
  const [data, setData] = useState<ReportResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailTo, setEmailTo] = useState('');
  const [sending, setSending] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const active = TYPES.find((t) => t.id === type) || TYPES[0];
  const rows = useMemo(() => data?.rows ?? data?.clicks ?? [], [data]);

  const generate = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api<ReportResult>(`/api/reports?type=${type}&days=${days}`);
      if (result && result.ok === false) throw new Error(result.error || 'Report failed.');
      setData(result);
    } catch (e) {
      setError(errMsg(e));
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  const downloadCsv = () => {
    const columns = COLUMNS[type];
    const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const lines = [columns.map((c) => escape(c.label)).join(',')];
    for (const row of rows) lines.push(columns.map((c) => escape(cell(row[c.key]))).join(','));
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `180news-${type}-report-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const emailReport = async () => {
    if (!emailTo.trim()) return;
    setSending(true);
    try {
      const summary = `${active.label} — last ${days} day${days === 1 ? '' : 's'}. ${rows.length} row${rows.length === 1 ? '' : 's'} recorded${data?.summary ? `, ${data.summary.impressions ?? 0} impressions and ${data.summary.clicks ?? 0} ad clicks` : ''}. Open the CMS for the full table.`;
      await api('/api/reports', { method: 'POST', body: { to_email: emailTo.trim(), report_type: type, days, body: summary } });
      setToast('Report emailed.');
      setEmailTo('');
    } catch (e) {
      setToast(errMsg(e));
    } finally {
      setSending(false);
      setTimeout(() => setToast(null), 3500);
    }
  };

  return (
    <>
      <PageHeader
        title="Reports"
        description="Generate a period report from the newsroom: activity, audit, analytics, ads or subscribers."
        actions={
          data ? (
            <Button variant="outline" onClick={downloadCsv} disabled={!rows.length} icon={<Download className="h-4 w-4" />}>
              Download CSV
            </Button>
          ) : undefined
        }
      />

      <Card className="mb-6">
        <CardHead title="Build a report" note="Every report reads straight from the newsroom log" />
        <div className="grid gap-4 p-5 sm:grid-cols-[2fr_1fr_auto] sm:items-end">
          <Select label="Report" value={type} onChange={(e) => setType(e.target.value as ReportType)} hint={active.note}>
            {TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </Select>
          <Select label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {PERIODS.map((p) => (
              <option key={p.days} value={p.days}>
                {p.label}
              </option>
            ))}
          </Select>
          <Button loading={loading} onClick={generate} icon={<RefreshCw className="h-4 w-4" />}>
            Generate
          </Button>
        </div>
      </Card>

      {error && <ErrorBox message={error} onRetry={generate} />}
      {loading && !data && <Spinner label="Building report" />}

      {data && !loading && (
        <Card>
          <CardHead
            title={active.label}
            note={`${rows.length} row${rows.length === 1 ? '' : 's'}${data.since ? ` · since ${fmtDate(data.since)}` : ''}`}
          />

          {type === 'ads' && data.summary && (
            <ul className="grid grid-cols-2 gap-3 border-b border-line p-5 sm:grid-cols-4">
              {[
                { label: 'Impressions', value: fmtNum(data.summary.impressions ?? 0) },
                { label: 'Clicks', value: fmtNum(data.summary.clicks ?? 0) },
                { label: 'Click-through rate', value: `${data.summary.ctr ?? 0}%` },
                { label: 'Active ads', value: fmtNum(data.summary.active_ads ?? 0) },
              ].map((s) => (
                <li key={s.label} className="rounded-xl border border-line bg-wash p-4">
                  <p className="text-sm font-bold text-muted">{s.label}</p>
                  <p className="mt-1 text-2xl font-extrabold tabular-nums text-ink">{s.value}</p>
                </li>
              ))}
            </ul>
          )}

          {rows.length === 0 ? (
            <p className="px-5 py-6 text-sm text-muted">Nothing recorded in this period.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-[12.5px] uppercase tracking-wide text-muted">
                    {COLUMNS[type].map((c) => (
                      <th key={c.key} className="px-5 py-3 font-black">
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 500).map((row, i) => (
                    <tr key={String(row.id ?? i)} className="border-b border-line/70 last:border-0">
                      {COLUMNS[type].map((c) => (
                        <td key={c.key} className="px-5 py-2.5 align-top">
                          {c.key === 'created_at' ? fmtDate(String(row[c.key] ?? '')) : cell(row[c.key])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {data && (
        <Card className="mt-6">
          <CardHead title="Email this report" note="Sends a summary; the full table stays in the CMS" />
          <div className="flex flex-wrap items-end gap-3 p-5">
            <Input
              label="Send to"
              type="email"
              value={emailTo}
              onChange={(e) => setEmailTo(e.target.value)}
              placeholder="newsroom@180news.co.za"
              className="min-w-[260px] flex-1"
            />
            <Button loading={sending} onClick={emailReport} disabled={!emailTo.trim()} icon={<Mail className="h-4 w-4" />}>
              Email report
            </Button>
          </div>
        </Card>
      )}

      {toast && <Toast message={toast} />}
    </>
  );
}
