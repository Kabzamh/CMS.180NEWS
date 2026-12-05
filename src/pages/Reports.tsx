import { useEffect, useState } from 'react';
import {
  Activity as ActivityIcon, ScrollText, BarChart3, Users, Megaphone,
  FileDown, Mail, Send, RefreshCw, Download,
} from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { useApi } from '../hooks/useApi';
import {
  PageHeader, Card, CardHead, Button, Input, Select, Badge,
  Spinner, ErrorBox, Toast, Empty, fmtDate, fmtNum,
} from '../components/ui';

const REPORT_TYPES = [
  { id: 'activity', label: 'Newsroom Activity', icon: ActivityIcon, desc: 'All newsroom actions: publishes, edits, team changes, settings.' },
  { id: 'audit', label: 'Audit Log', icon: ScrollText, desc: 'Complete audit trail of who did what across the CMS.' },
  { id: 'analytics', label: 'Traffic Analytics', icon: BarChart3, desc: 'Click stats, story reads, ad impressions and page visits.' },
  { id: 'subscribers', label: 'Subscribers', icon: Users, desc: 'Reader subscriptions with status, sections, and frequency.' },
  { id: 'ads', label: 'Ads Performance', icon: Megaphone, desc: 'CPC metrics: impressions, clicks, CTR, and active ad slots.' },
];

const PERIODS = [
  { id: 1, label: 'Last 24 hours' },
  { id: 7, label: 'Last 7 days' },
  { id: 30, label: 'Last 30 days' },
  { id: 90, label: 'Last 90 days' },
];

export default function ReportsPage() {
  const [reportType, setReportType] = useState('activity');
  const [days, setDays] = useState(7);
  const [emailTo, setEmailTo] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const report = useApi<any>(
    () => api(`/api/reports?type=${reportType}&days=${days}`),
    [reportType, days]
  );

  useEffect(() => {
    document.title = 'Reports · 180news Newsroom CMS';
  }, []);

  const flash = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 3500); };

  const exportCsv = () => {
    const rows = report.data?.rows || report.data?.clicks || [];
    if (!Array.isArray(rows) || !rows.length) {
      flash('No data to export.');
      return;
    }
    const keys = Object.keys(rows[0]);
    const cell = (v: unknown) => {
      const text = String(v ?? '');
      return '"' + (/^[=+\-@\t\r]/.test(text) ? "'" + text : text).replace(/"/g, '""') + '"';
    };
    const csv = '\ufeff' + [keys.join(','), ...rows.map((r: any) => keys.map(k => cell(r[k])).join(','))].join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `180news-report-${reportType}-${days}d-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    flash('CSV exported.');
  };

  const exportPdf = () => {
    const rows = report.data?.rows || report.data?.clicks || [];
    const typeLabel = REPORT_TYPES.find((r) => r.id === reportType)?.label || reportType;
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>180news ${typeLabel} Report</title>
<style>
body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 32px; color: #1a1a1a; }
h1 { font-size: 24px; border-bottom: 2px solid #1a1a1a; padding-bottom: 8px; }
.meta { color: #666; font-size: 13px; margin-bottom: 24px; }
table { width: 100%; border-collapse: collapse; font-size: 12px; }
th { background: #f0f0f0; text-align: left; padding: 6px 8px; border: 1px solid #ddd; }
td { padding: 5px 8px; border: 1px solid #ddd; }
tr:nth-child(even) td { background: #fafafa; }
</style></head><body>
<h1>180news ${typeLabel} Report</h1>
<p class="meta">Generated: ${new Date().toISOString()} · Period: last ${days} days · Total rows: ${Array.isArray(rows) ? rows.length : 0}</p>
<table><thead><tr>${Object.keys(rows[0] || {}).map((k) => `<th>${k}</th>`).join('')}</tr></thead>
<tbody>${rows.map((r: any) => `<tr>${Object.keys(rows[0] || {}).map((k) => `<td>${String(r[k] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>
</body></html>`;
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `180news-report-${reportType}-${days}d.html`;
    link.click();
    URL.revokeObjectURL(url);
    flash('Report downloaded. Open in a browser and use Print → Save as PDF.');
  };

  const sendEmail = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailTo.trim())) {
      flash('Enter a valid email address.');
      return;
    }
    setBusy('email');
    try {
      const res = await api('/api/reports', {
        method: 'POST',
        body: { to_email: emailTo.trim(), report_type: reportType, days, body: emailBody.trim() },
      });
      flash(`Report emailed to ${emailTo.trim()}.`);
      setEmailBody('');
    } catch (e) {
      flash(errMsg(e));
    } finally {
      setBusy(null);
    }
  };

  const refresh = () => { report.reload(true); flash('Report refreshed.'); };

  const rows = report.data?.rows || report.data?.clicks || [];
  const isAnalytics = reportType === 'analytics';
  const columns = Array.isArray(rows) && rows.length ? Object.keys(rows[0]) : [];
  const currentType = REPORT_TYPES.find((r) => r.id === reportType)!;

  return (
    <>
      <PageHeader
        eyebrow="Desk"
        title="Reports"
        description="Generate and export newsroom activity, audit logs, analytics, and subscriber reports. Download as PDF or email them directly."
        actions={
          <div className="flex gap-2">
            <Button variant="outline" icon={<RefreshCw className="h-4 w-4" />} onClick={refresh} loading={report.loading}>
              Refresh
            </Button>
          </div>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {REPORT_TYPES.map((rt) => {
          const Icon = rt.icon;
          const active = reportType === rt.id;
          return (
            <button
              key={rt.id}
              type="button"
              onClick={() => setReportType(rt.id)}
              className={`rounded-xl border p-4 text-left transition-all ${
                active ? 'border-brand bg-brand-tint ring-2 ring-brand/15' : 'border-line bg-paper hover:border-brand/40'
              }`}
            >
              <Icon className={`h-5 w-5 ${active ? 'text-brand' : 'text-muted'}`} />
              <p className={`mt-2 text-[14px] font-bold ${active ? 'text-brand' : 'text-ink'}`}>{rt.label}</p>
              <p className="mt-1 text-[12px] text-muted line-clamp-2">{rt.desc}</p>
            </button>
          );
        })}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHead title={currentType.label} note={`Last ${days} days`} />
            <div className="px-5 py-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2">
                  <span className="text-[13px] font-bold text-muted">Period:</span>
                  <select
                    value={days}
                    onChange={(e) => setDays(Number(e.target.value))}
                    className="h-9 rounded-lg border border-line bg-paper px-3 text-[13px] text-ink outline-none focus:border-brand"
                  >
                    {PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </select>
                </label>
                <div className="ml-auto flex gap-2">
                  <Button size="sm" variant="outline" icon={<Download className="h-3.5 w-3.5" />} onClick={exportCsv} disabled={!rows.length}>
                    CSV
                  </Button>
                  <Button size="sm" variant="outline" icon={<FileDown className="h-3.5 w-3.5" />} onClick={exportPdf} disabled={!rows.length}>
                    PDF
                  </Button>
                </div>
              </div>
            </div>
            {report.loading && !report.data ? (
              <Spinner label="Loading report" />
            ) : report.error ? (
              <ErrorBox message={report.error} onRetry={() => report.reload()} />
            ) : !rows.length ? (
              <Empty title="No data for this period"><p className="px-5 py-2 text-[13px] text-muted">Try a longer period or a different report type.</p></Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="border-b border-line bg-wash">
                      {columns.map((c) => (
                        <th key={c} className="whitespace-nowrap px-4 py-2 text-left font-bold text-muted uppercase tracking-wide">{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, 200).map((row: any, i: number) => (
                      <tr key={i} className="border-b border-line/50 hover:bg-wash">
                        {columns.map((c) => (
                          <td key={c} className="whitespace-nowrap px-4 py-2 text-ink">
                            {c === 'created_at' ? fmtDate(row[c]) : typeof row[c] === 'object' ? JSON.stringify(row[c]) : String(row[c] ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {rows.length > 200 && (
                  <p className="px-5 py-3 text-[12px] text-muted">Showing first 200 of {rows.length} rows. Use CSV export for all data.</p>
                )}
              </div>
            )}
          </Card>

          {report.data && (
            <Card>
              <CardHead title="Summary" />
              <div className="px-5 py-4">
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <li className="rounded-lg border border-line bg-paper p-3">
                    <p className="text-[12px] font-bold text-muted uppercase">Rows</p>
                    <p className="mt-1 text-2xl font-extrabold text-ink">{fmtNum(report.data.count ?? rows.length)}</p>
                  </li>
                  <li className="rounded-lg border border-line bg-paper p-3">
                    <p className="text-[12px] font-bold text-muted uppercase">Report type</p>
                    <p className="mt-1 text-lg font-bold text-ink">{report.data.type}</p>
                  </li>
                  <li className="rounded-lg border border-line bg-paper p-3">
                    <p className="text-[12px] font-bold text-muted uppercase">Since</p>
                    <p className="mt-1 text-sm font-bold text-ink">{report.data.since ? fmtDate(report.data.since) : '—'}</p>
                  </li>
                  <li className="rounded-lg border border-line bg-paper p-3">
                    <p className="text-[12px] font-bold text-muted uppercase">Status</p>
                    <p className="mt-1"><Badge tone="published">Ready</Badge></p>
                  </li>
                </ul>
              </div>
            </Card>
          )}
          {report.data && reportType === "ads" && report.data.summary && (
            <Card>
              <CardHead title="CPC Summary" note="Impressions, clicks and click-through rate" />
              <div className="px-5 py-4">
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <li className="rounded-lg border border-line bg-paper p-3">
                    <p className="text-[12px] font-bold text-muted uppercase">Impressions</p>
                    <p className="mt-1 text-2xl font-extrabold text-ink">{fmtNum(report.data.summary.impressions)}</p>
                  </li>
                  <li className="rounded-lg border border-line bg-paper p-3">
                    <p className="text-[12px] font-bold text-muted uppercase">Clicks</p>
                    <p className="mt-1 text-2xl font-extrabold text-ink">{fmtNum(report.data.summary.clicks)}</p>
                  </li>
                  <li className="rounded-lg border border-line bg-paper p-3">
                    <p className="text-[12px] font-bold text-muted uppercase">CTR</p>
                    <p className="mt-1 text-2xl font-extrabold text-brand">{report.data.summary.ctr}%</p>
                  </li>
                  <li className="rounded-lg border border-line bg-paper p-3">
                    <p className="text-[12px] font-bold text-muted uppercase">Active Ads</p>
                    <p className="mt-1 text-2xl font-extrabold text-ink">{fmtNum(report.data.summary.active_ads)}</p>
                  </li>
                </ul>
              </div>
            </Card>
          )}
          {report.data && reportType === "ads" && report.data.ads && report.data.ads.length > 0 && (
            <Card>
              <CardHead title="Ad Slots" note={String(report.data.ads.length) + " configured"} />
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="border-b border-line bg-wash">
                      <th className="whitespace-nowrap px-4 py-2 text-left font-bold text-muted uppercase tracking-wide">Slot</th>
                      <th className="whitespace-nowrap px-4 py-2 text-left font-bold text-muted uppercase tracking-wide">Name</th>
                      <th className="whitespace-nowrap px-4 py-2 text-left font-bold text-muted uppercase tracking-wide">Advertiser</th>
                      <th className="whitespace-nowrap px-4 py-2 text-left font-bold text-muted uppercase tracking-wide">Position</th>
                      <th className="whitespace-nowrap px-4 py-2 text-left font-bold text-muted uppercase tracking-wide">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.data.ads.map((ad: any, i: number) => (
                      <tr key={i} className="border-b border-line/50 hover:bg-wash">
                        <td className="whitespace-nowrap px-4 py-2 text-ink">{ad.slot}</td>
                        <td className="whitespace-nowrap px-4 py-2 text-ink">{ad.slot_name}</td>
                        <td className="whitespace-nowrap px-4 py-2 text-ink">{ad.advertiser}</td>
                        <td className="whitespace-nowrap px-4 py-2 text-ink">{ad.position}</td>
                        <td className="whitespace-nowrap px-4 py-2 text-ink">{ad.enabled === "true" ? <Badge tone="published">Active</Badge> : <Badge tone="draft">Inactive</Badge>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>

        <Card className="h-fit">
          <CardHead title="Email this report" note="Send to yourself or a colleague" />
          <div className="space-y-3 p-5">
            {toast && <Toast message={toast} />}
            <label className="block">
              <span className="text-[13px] font-bold text-muted">Recipient email</span>
              <Input
                type="email"
                value={emailTo}
                onChange={(e) => setEmailTo(e.target.value)}
                placeholder="you@180news.co.za"
                className="mt-1"
              />
            </label>
            <label className="block">
              <span className="text-[13px] font-bold text-muted">Message (optional)</span>
              <textarea
                value={emailBody}
                onChange={(e) => setEmailBody(e.target.value)}
                placeholder="Add a note for the recipient..."
                rows={4}
                className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-2 text-[13px] text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
              />
            </label>
            <div className="flex items-center gap-2 rounded-lg border border-line bg-wash px-3 py-2">
              <Badge tone="wash">{currentType.label}</Badge>
              <Badge tone="wash">{days} days</Badge>
            </div>
            <Button
              icon={<Send className="h-4 w-4" />}
              loading={busy === 'email'}
              onClick={sendEmail}
              disabled={!emailTo.trim()}
              className="w-full"
            >
              Email report
            </Button>
            <p className="text-[12px] text-off">
              The report data is sent to the database, logged in the activity feed, and the recipient receives the summary via the newsroom notification system.
            </p>
          </div>
        </Card>
      </div>
    </>
  );
}
