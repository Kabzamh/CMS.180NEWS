import { useEffect, useState } from 'react';
import { Workflow, Plus, Trash2, Pencil, Play, Power } from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { api, errMsg } from '../lib/api';
import { PageHeader, Card, Button, Input, Spinner, ErrorBox, Toast, Empty, fmtDate, Pill } from '../components/ui';
import type { Automation, AutomationKind, SchedulerStatus } from '../lib/types';

const KIND_LABEL: Record<AutomationKind, string> = {
  schedule: 'Schedule',
  notify: 'Notify',
  republish: 'Republish',
  custom: 'Custom',
};

export default function AutomationsPage() {
  const list = useApi<{ automations: Automation[] }>(() => api('/api/automations'), []);
  const scheduler = useApi<SchedulerStatus>(() => api('/api/automations?scheduler=1'), []);
  const [openId, setOpenId] = useState<number | 'new' | null>(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<AutomationKind>('schedule');
  const [config, setConfig] = useState('{}');
  const [enabled, setEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [delId, setDelId] = useState<number | null>(null);
  const [togglingScheduler, setTogglingScheduler] = useState(false);

  useEffect(() => {
    document.title = 'Automations · 180news Newsroom CMS';
  }, []);

  const automations = list.data?.automations || [];
  const sched = scheduler.data;

  const openAutomation = (a?: Automation) => {
    if (a) {
      setOpenId(a.id);
      setName(a.name);
      setKind(a.kind);
      setConfig(JSON.stringify(a.config, null, 2));
      setEnabled(a.enabled);
    } else {
      setOpenId('new');
      setName('');
      setKind('schedule');
      setConfig('{}');
      setEnabled(true);
    }
  };

  const close = () => setOpenId(null);

  const save = async () => {
    setSaving(true);
    try {
      let parsedConfig: Record<string, unknown> = {};
      try {
        parsedConfig = config.trim() ? JSON.parse(config) : {};
      } catch {
        setToast('Config must be valid JSON.');
        setSaving(false);
        return;
      }
      const payload = { name: name.trim() || 'Untitled automation', kind, config: parsedConfig, enabled };
      if (openId === 'new') {
        await api('/api/automations', { method: 'POST', body: payload });
        setToast('Automation created.');
      } else if (openId) {
        await api('/api/automations', { method: 'PUT', body: { id: openId, ...payload } });
        setToast('Automation saved.');
      }
      close();
      await list.reload(true);
    } catch (e) {
      setToast(errMsg(e));
    } finally {
      setSaving(false);
      setTimeout(() => setToast(null), 2500);
    }
  };

  const toggleEnabled = async (a: Automation) => {
    try {
      await api('/api/automations', { method: 'PUT', body: { id: a.id, enabled: !a.enabled } });
      await list.reload(true);
    } catch (e) {
      setToast(errMsg(e));
      setTimeout(() => setToast(null), 2500);
    }
  };

  const runScheduler = async () => {
    setTogglingScheduler(true);
    try {
      await api('/api/automations/scheduler', { method: 'POST' });
      setToast('Scheduler run triggered.');
      await scheduler.reload(true);
    } catch (e) {
      setToast(errMsg(e));
    } finally {
      setTogglingScheduler(false);
      setTimeout(() => setToast(null), 2500);
    }
  };

  const toggleScheduler = async () => {
    setTogglingScheduler(true);
    try {
      const target = !(sched?.enabled ?? false);
      await api('/api/automations/scheduler', { method: 'POST', body: { enabled: target } });
      setToast(`Scheduler ${target ? 'enabled' : 'disabled'}.`);
      await scheduler.reload(true);
    } catch (e) {
      setToast(errMsg(e));
    } finally {
      setTogglingScheduler(false);
      setTimeout(() => setToast(null), 2500);
    }
  };

  const remove = async () => {
    if (!delId) return;
    try {
      await api('/api/automations', { method: 'DELETE', body: { id: delId } });
      setToast('Automation deleted.');
      if (openId === delId) close();
      await list.reload(true);
    } catch (e) {
      setToast(errMsg(e));
    } finally {
      setDelId(null);
      setTimeout(() => setToast(null), 2500);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Desk"
        title="Automations"
        description="Recurring tasks, scheduling rules and recurring actions that run on their own."
        actions={
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => openAutomation()}>
            New automation
          </Button>
        }
      />

      {/* Scheduler status card */}
      <Card className="mb-6 p-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-extrabold text-ink">Publication Scheduler</h2>
            <p className="mt-1 text-sm text-muted">
              {sched?.enabled
                ? `Active — publishing scheduled stories since ${sched.not_before ? fmtDate(sched.not_before) : 'now'}.`
                : 'Inactive — scheduled stories will not auto-publish.'}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button
              icon={<Play className="h-4 w-4" />}
              loading={togglingScheduler}
              onClick={runScheduler}
              variant="outline"
            >
              Run now
            </Button>
            <Button
              icon={<Power className="h-4 w-4" />}
              loading={togglingScheduler}
              onClick={toggleScheduler}
              variant={sched?.enabled ? 'danger' : 'navy'}
            >
              {sched?.enabled ? 'Disable' : 'Enable'}
            </Button>
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div>
          {list.loading && !list.data ? (
            <Spinner label="Loading automations" />
          ) : list.error ? (
            <ErrorBox message={list.error} onRetry={() => list.reload()} />
          ) : automations.length === 0 ? (
            <Card>
              <Empty icon={<Workflow className="h-8 w-8" />} title="No automations yet">
                Create a recurring rule — scheduling, notifications or republishing — and it will run on its own.
              </Empty>
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {automations.map((a) => (
                <Card key={a.id} className={`p-4 transition-colors hover:border-navy ${openId === a.id ? 'border-navy' : ''}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-extrabold text-ink">{a.name}</h3>
                      <p className="text-sm text-muted">{KIND_LABEL[a.kind]} · {fmtDate(a.updated_at)}</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${a.enabled ? 'bg-green-100 text-green-800' : 'bg-muted text-muted'}`}>
                      {a.enabled ? 'On' : 'Off'}
                    </span>
                  </div>
                  <div className="mt-3 flex gap-3">
                    <button
                      type="button"
                      className="inline-flex cursor-pointer items-center gap-1 text-xs font-bold text-brand hover:underline"
                      onClick={() => toggleEnabled(a)}
                    >
                      <Power className="h-3 w-3" /> {a.enabled ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      className="inline-flex cursor-pointer items-center gap-1 text-xs font-bold text-brand hover:underline"
                      onClick={() => openAutomation(a)}
                    >
                      <Pencil className="h-3 w-3" /> Edit
                    </button>
                    <button
                      type="button"
                      className="inline-flex cursor-pointer items-center gap-1 text-xs font-bold text-brand hover:underline"
                      onClick={() => setDelId(a.id)}
                    >
                      <Trash2 className="h-3 w-3" /> Delete
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>

        {openId !== null && (
          <Card className="h-fit p-5 lg:sticky lg:top-6">
            <h2 className="mb-3 text-lg font-extrabold">{openId === 'new' ? 'New automation' : 'Edit automation'}</h2>
            <div className="space-y-3">
              <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Automation name" />
              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-muted">Kind</label>
                <select
                  className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-navy"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as AutomationKind)}
                >
                  <option value="schedule">Schedule</option>
                  <option value="notify">Notify</option>
                  <option value="republish">Republish</option>
                  <option value="custom">Custom</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-muted">Config (JSON)</label>
                <textarea
                  className="w-full rounded-md border border-line bg-paper px-3 py-2 font-mono text-xs text-ink outline-none focus:border-navy"
                  rows={8}
                  value={config}
                  onChange={(e) => setConfig(e.target.value)}
                />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="h-4 w-4 accent-navy"
                />
                Enabled
              </label>
            </div>
            <div className="mt-4 flex gap-2">
              <Button loading={saving} onClick={save}>Save</Button>
              <Button variant="outline" onClick={close}>Cancel</Button>
            </div>
          </Card>
        )}
      </div>

      {delId !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-deep/70 p-4">
          <div className="w-full max-w-md border border-line bg-paper p-6">
            <h3 className="text-lg font-extrabold">Delete this automation?</h3>
            <p className="mt-2 text-sm text-muted">This cannot be undone.</p>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDelId(null)}>Cancel</Button>
              <Button variant="danger" onClick={remove}>Delete</Button>
            </div>
          </div>
        </div>
      )}

      {toast && <Toast message={toast} />}
    </>
  );
}
