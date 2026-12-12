import { Download, Plus, RefreshCw, Search } from 'lucide-react';
import { useState } from 'react';
import { Button, Card, CardHead, Empty, ErrorBox, Input, PageHeader, Spinner, Toast, cn, fmtDate, fmtNum } from '../components/ui';
import { api, errMsg } from '../lib/api';
import { useApi } from '../hooks/useApi';

interface AuditItem {
  id: number;
  actor?: string;
  entity_type?: string;
  entity_id?: number;
  action?: string;
  summary?: string;
  created_at: string;
}

interface AuditPage {
  items?: AuditItem[];
  more?: boolean;
}

interface BackupItem {
  name: string;
  at: string;
  kind?: string;
  size?: number;
}

const DESK = '/api/team?resource=desk';

function humanSize(bytes?: number): string {
  if (!bytes || bytes < 1024) return `${fmtNum(bytes || 0)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function Logs() {
  const [tab, setTab] = useState<'audit' | 'backups'>('audit');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [older, setOlder] = useState<AuditItem[]>([]);
  const [olderLoading, setOlderLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const audit = useApi<AuditPage>(
    async () => {
      const params = new URLSearchParams({ view: 'audit', limit: '50' });
      if (query) params.set('q', query);
      return api<AuditPage>(`${DESK}&${params.toString()}`);
    },
    [query],
  );

  const backups = useApi<BackupItem[]>(() => api<BackupItem[]>(`${DESK}&view=backups`), []);

  const rows = [...(audit.data?.items ?? []), ...older];
  const hasMore = !!audit.data?.more || older.length > 0;

  const flash = (message: string) => {
    setToast(message);
    setTimeout(() => setToast(null), 3500);
  };

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setOlder([]);
    setQuery(q.trim());
  };

  const loadOlder = async () => {
    const last = rows[rows.length - 1];
    if (!last) return;
    setOlderLoading(true);
    try {
      const params = new URLSearchParams({ view: 'audit', limit: '50', before: String(last.id) });
      if (query) params.set('q', query);
      const page = await api<AuditPage>(`${DESK}&${params.toString()}`);
      setOlder((prev) => [...prev, ...(page?.items ?? [])]);
    } catch (e) {
      flash(errMsg(e));
    } finally {
      setOlderLoading(false);
    }
  };

  const downloadCsv = async () => {
    try {
      const params = new URLSearchParams({ view: 'audit', limit: '5000' });
      if (query) params.set('q', query);
      const page = await api<AuditPage>(`${DESK}&${params.toString()}`);
      const csvRows = page?.items ?? [];
      const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
      const lines = [['When', 'Who', 'Item', 'Action', 'Detail'].map(escape).join(',')];
      for (const r of csvRows) {
        lines.push([r.created_at || '', r.actor || '', r.entity_type || '', r.action || '', r.summary || ''].map((v) => escape(v)).join(','));
      }
      const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `180news-audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      flash(errMsg(e));
    }
  };

  const backUpNow = async () => {
    setBusy(true);
    try {
      await api(DESK, { method: 'POST', body: { action: 'backup', kind: 'manual' } });
      flash('Backup created.');
      await backups.reload();
    } catch (e) {
      flash(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const tabButton = (id: 'audit' | 'backups', label: string) => (
    <button
      type="button"
      onClick={() => setTab(id)}
      className={cn(
        'h-10 cursor-pointer rounded-lg px-4 text-sm font-bold transition-colors',
        tab === id ? 'bg-navy text-white' : 'border border-line-strong bg-paper text-ink hover:bg-wash',
      )}
      aria-pressed={tab === id}
    >
      {label}
    </button>
  );

  return (
    <>
      <PageHeader
        title="Backups and audit log"
        description="Everything the desk has changed, and snapshots of the newsroom content."
        actions={
          <div className="flex flex-wrap gap-2">
            {tabButton('audit', 'Audit log')}
            {tabButton('backups', 'Backups')}
          </div>
        }
      />

      {tab === 'audit' && (
        <Card>
          <CardHead title="Audit log" note="Newest first · Johannesburg dates" />
          <form onSubmit={submitSearch} className="flex flex-wrap items-end gap-3 border-b border-line p-5">
            <Input
              label="Search the log"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="A headline, a name, an action…"
              className="min-w-[240px] flex-1"
            />
            <Button variant="outline" type="submit" icon={<Search className="h-4 w-4" />}>
              Search
            </Button>
            <Button variant="ghost" onClick={downloadCsv} icon={<Download className="h-4 w-4" />}>
              CSV
            </Button>
          </form>

          {audit.error && (
            <div className="p-5">
              <ErrorBox message={audit.error} onRetry={() => void audit.reload()} />
            </div>
          )}
          {audit.loading && !rows.length && (
            <div className="p-5">
              <Spinner label="Loading the log" />
            </div>
          )}
          {!audit.loading && !audit.error && rows.length === 0 && (
            <div className="p-5">
              <Empty title="No entries">Nothing matches this search in the audit log.</Empty>
            </div>
          )}

          {rows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-[12.5px] uppercase tracking-wide text-muted">
                    <th className="px-5 py-3 font-black">When</th>
                    <th className="px-5 py-3 font-black">Who</th>
                    <th className="px-5 py-3 font-black">Item</th>
                    <th className="px-5 py-3 font-black">Action</th>
                    <th className="px-5 py-3 font-black">Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b border-line/70 last:border-0">
                      <td className="whitespace-nowrap px-5 py-2.5 align-top text-muted">{fmtDate(r.created_at)}</td>
                      <td className="px-5 py-2.5 align-top font-semibold">{r.actor || '—'}</td>
                      <td className="px-5 py-2.5 align-top">
                        {r.entity_type || '—'}
                        {r.entity_id ? ` #${r.entity_id}` : ''}
                      </td>
                      <td className="px-5 py-2.5 align-top">{r.action || '—'}</td>
                      <td className="px-5 py-2.5 align-top">{r.summary || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {hasMore && (
            <div className="border-t border-line p-4 text-center">
              <Button variant="outline" onClick={loadOlder} loading={olderLoading}>
                Load older entries
              </Button>
            </div>
          )}
        </Card>
      )}

      {tab === 'backups' && (
        <Card>
          <CardHead title="Content backups" note="The last twenty snapshots of the newsroom's stories" />
          <div className="flex items-center gap-3 border-b border-line p-5">
            <Button loading={busy} onClick={backUpNow} icon={<Plus className="h-4 w-4" />}>
              Back up now
            </Button>
            <Button variant="ghost" onClick={() => void backups.reload()} icon={<RefreshCw className="h-4 w-4" />}>
              Refresh
            </Button>
          </div>
          {backups.error && (
            <div className="p-5">
              <ErrorBox message={backups.error} onRetry={() => void backups.reload()} />
            </div>
          )}
          {backups.loading && !backups.data && (
            <div className="p-5">
              <Spinner label="Loading backups" />
            </div>
          )}
          {backups.data !== null && backups.data.length === 0 && !backups.error && (
            <div className="p-5">
              <Empty title="No backups yet">Create the first snapshot with “Back up now”.</Empty>
            </div>
          )}
          {backups.data && backups.data.length > 0 && (
            <ul className="divide-y divide-line">
              {backups.data.map((b) => (
                <li key={b.name} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-ink">{b.name}</p>
                    <p className="text-sm text-muted">
                      {fmtDate(b.at)} · {b.kind || 'auto'} · {humanSize(b.size)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {toast && <Toast message={toast} />}
    </>
  );
}
