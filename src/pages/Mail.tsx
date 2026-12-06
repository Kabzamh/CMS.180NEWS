import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Mail as MailIcon, Send, Inbox, PenLine, Star, Reply, Trash2, FileText, Archive,
  Search, RefreshCw, CheckSquare, Square, X, ArchiveRestore, Undo2, ChevronLeft, Menu, Plus,
  Paperclip,
} from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { api, ApiError, errMsg } from '../lib/api';
import { useDebounced } from '../hooks/useLoad';
import {
  Card, Button, Select, Input, Spinner, ErrorBox, Toast, Empty, fmtDate, cn, Badge,
} from '../components/ui';
import type { EmailAccountRow } from '../lib/types';
import { uploadAttachment } from '../lib/mail';

interface MailMsg {
  id: number;
  from_name: string;
  from_email: string;
  to_name: string;
  to_email: string;
  cc_email: string;
  subject: string;
  body: string;
  read: boolean;
  starred: boolean;
  draft: boolean;
  created_at: string;
  updated_at: string;
}

interface Directory {
  authors: Array<{ id: number; name: string; email: string; title: string }>;
  team: Array<{ id: number; name: string; email: string; role: string }>;
}

type Box = 'inbox' | 'starred' | 'sent' | 'drafts' | 'archive' | 'trash';

const FOLDERS: Array<{ id: Box; label: string; icon: typeof Inbox }> = [
  { id: 'inbox', label: 'Inbox', icon: Inbox },
  { id: 'starred', label: 'Starred', icon: Star },
  { id: 'sent', label: 'Sent', icon: Send },
  { id: 'drafts', label: 'Drafts', icon: FileText },
  { id: 'archive', label: 'Archive', icon: Archive },
  { id: 'trash', label: 'Trash', icon: Trash2 },
];

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase();
}

const AVATAR_COLORS = ['#1a73e8', '#188038', '#e37400', '#c5221f', '#9334e6', '#12847a'];
function avatarColor(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash << 5) - hash + name.charCodeAt(i);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function Avatar({ name }: { name: string }) {
  return (
    <span
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-white"
      style={{ backgroundColor: avatarColor(name || '?') }}
    >
      {initials(name || '?')}
    </span>
  );
}

export default function MailPage() {
  const [box, setBox] = useState<Box>('inbox');
  const [foldersOpen, setFoldersOpen] = useState(true);
  const [q, setQ] = useState('');
  const debouncedQ = useDebounced(q, 300);
  const list = useApi<{ items: MailMsg[] }>(
    () => api(`/api/mail?box=${box}${debouncedQ ? `&q=${encodeURIComponent(debouncedQ)}` : ''}`),
    [box, debouncedQ]
  );
  const directory = useApi<Directory>(() => api('/api/mail?resource=directory'), []);
  const [compose, setCompose] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [toEmail, setToEmail] = useState('');
  const [ccEmail, setCcEmail] = useState('');
  const [showToSuggest, setShowToSuggest] = useState(false);
  const [showCcSuggest, setShowCcSuggest] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const toSuggestRef = useRef<HTMLDivElement>(null);
  const ccSuggestRef = useRef<HTMLDivElement>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [draftId, setDraftId] = useState<number | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const saveDraftTimer = useRef<number | null>(null);

  // ---- Domain email account management ----
  const emailAccounts = useApi<{ accounts: EmailAccountRow[]; domain: string }>(() => api('/api/email-accounts'), []);
  const [newLocalPart, setNewLocalPart] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [emailFields, setEmailFields] = useState<Record<string, string>>({});
  const [addingEmail, setAddingEmail] = useState(false);
  const [busyEmailId, setBusyEmailId] = useState<number | null>(null);

  useEffect(() => {
    document.title = 'Mail · 180news Newsroom CMS';
  }, []);

  useEffect(() => {
    setChecked(new Set());
    setSelectedId(null);
  }, [box]);

  const recipients = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of directory.data?.team || []) {
      if (t.email) map.set(t.email.toLowerCase(), `${t.name} (${t.role})`);
    }
    for (const a of directory.data?.authors || []) {
      if (a.email && !map.has(a.email.toLowerCase())) map.set(a.email.toLowerCase(), `${a.name}${a.title ? ` · ${a.title}` : ''}`);
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [directory.data]);

  const items = list.data?.items || [];
  const selected = items.find((m) => m.id === selectedId) || null;
  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const refresh = () => list.reload(true);

  const openCompose = (prefill?: { to?: string; subject?: string; body?: string; draftId?: number; cc?: string }) => {
    setToEmail(prefill?.to || '');
    setCcEmail(prefill?.cc || '');
    setSubject(prefill?.subject || '');
    setBody(prefill?.body || '');
    setDraftId(prefill?.draftId ?? null);
    setFields({});
    setCompose(true);
    setSelectedId(null);
  };

  const closeCompose = () => {
    setCompose(false);
    setDraftId(null);
  };

  // Autosave to Drafts while composing — the same quiet background save
  // Gmail does the moment you start typing a message.
  useEffect(() => {
    if (!compose) return;
    if (!toEmail.trim() && !subject.trim() && !body.trim()) return;
    if (saveDraftTimer.current) window.clearTimeout(saveDraftTimer.current);
    saveDraftTimer.current = window.setTimeout(async () => {
      try {
        if (draftId) {
          await api('/api/team?resource=mail', { method: 'PUT', body: { id: draftId, to_email: toEmail, cc_email: ccEmail, subject, body } });
        } else {
          const row = await api<MailMsg>('/api/team?resource=mail', { method: 'POST', body: { draft: true, to_email: toEmail, cc_email: ccEmail, subject, body } });
          setDraftId(row.id);
        }
        if (box === 'drafts') list.reload(true);
      } catch {
        /* silent autosave */
      }
    }, 900);
    return () => {
      if (saveDraftTimer.current) window.clearTimeout(saveDraftTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toEmail, ccEmail, subject, body, compose]);

  // Close suggestion dropdowns on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (toSuggestRef.current && !toSuggestRef.current.contains(e.target as Node)) {
        setShowToSuggest(false);
      }
      if (ccSuggestRef.current && !ccSuggestRef.current.contains(e.target as Node)) {
        setShowCcSuggest(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleAttachment = async () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.onchange = async () => {
      const files = Array.from(input.files || []);
      if (!files.length) return;
      try {
        const attList: string[] = [];
        for (const file of files) {
          const result = await uploadAttachment(file);
          attList.push(`📎 ${result.name} (${(result.size / 1024).toFixed(0)} KB)`);
        }
        setBody((prev) => (prev ? prev + '\n\n' + attList.join('\n') : attList.join('\n')));
      } catch (err) {
        flash('Attachment failed: ' + (err instanceof Error ? err.message : String(err)));
      }
    };
    input.click();
  };

  const send = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFields({});
    try {
      await api('/api/team?resource=mail', { method: 'POST', body: { to_email: toEmail, cc_email: ccEmail, subject, body, draft_id: draftId } });
      flash('Message sent.');
      closeCompose();
      setToEmail('');
      setSubject('');
      setBody('');
      setBox('sent');
      window.dispatchEvent(new Event('mail-changed'));
      await list.reload(true);
    } catch (err) {
      if (err instanceof ApiError && err.fields) setFields(err.fields);
      flash(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const discardDraft = async () => {
    if (draftId) {
      try {
        await api('/api/team?resource=mail', { method: 'DELETE', body: { id: draftId } });
      } catch {
        /* ignore */
      }
    }
    closeCompose();
    await list.reload(true);
  };

  const openMsg = async (m: MailMsg) => {
    if (m.draft) {
      openCompose({ to: m.to_email, subject: m.subject, body: m.body, draftId: m.id });
      return;
    }
    setSelectedId(m.id);
    setCompose(false);
    if (!m.read && box === 'inbox') {
      try {
        await api('/api/team?resource=mail', { method: 'PUT', body: { id: m.id, read: true } });
        window.dispatchEvent(new Event('mail-changed'));
        await list.reload(true);
      } catch {
        /* ignore */
      }
    }
  };

  const toggleStar = async (m: MailMsg, e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      await api('/api/team?resource=mail', { method: 'PUT', body: { id: m.id, starred: !m.starred } });
      await list.reload(true);
    } catch (err) {
      flash(errMsg(err));
    }
  };

  const toggleCheck = (id: number, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allChecked = items.length > 0 && items.every((m) => checked.has(m.id));
  const toggleCheckAll = () => {
    setChecked(allChecked ? new Set() : new Set(items.map((m) => m.id)));
  };

  const bulkIds = () => (checked.size ? [...checked] : selectedId ? [selectedId] : []);

  const bulkArchive = async () => {
    const ids = bulkIds();
    if (!ids.length) return;
    try {
      await api('/api/team?resource=mail', { method: 'PUT', body: { ids, archived: true } });
      flash(ids.length > 1 ? `${ids.length} conversations archived.` : 'Archived.');
      setChecked(new Set());
      setSelectedId(null);
      window.dispatchEvent(new Event('mail-changed'));
      await list.reload(true);
    } catch (err) {
      flash(errMsg(err));
    }
  };

  const bulkTrash = async () => {
    const ids = bulkIds();
    if (!ids.length) return;
    try {
      await api('/api/team?resource=mail', { method: 'PUT', body: { ids, deleted: true } });
      flash(ids.length > 1 ? `${ids.length} conversations moved to Trash.` : 'Moved to Trash.');
      setChecked(new Set());
      setSelectedId(null);
      window.dispatchEvent(new Event('mail-changed'));
      await list.reload(true);
    } catch (err) {
      flash(errMsg(err));
    }
  };

  const bulkRestore = async () => {
    const ids = bulkIds();
    if (!ids.length) return;
    try {
      await api('/api/team?resource=mail', { method: 'PUT', body: { ids, deleted: false, archived: false } });
      flash(ids.length > 1 ? `${ids.length} conversations restored.` : 'Restored to Inbox.');
      setChecked(new Set());
      setSelectedId(null);
      window.dispatchEvent(new Event('mail-changed'));
      await list.reload(true);
    } catch (err) {
      flash(errMsg(err));
    }
  };

  const bulkDeleteForever = async () => {
    const ids = bulkIds();
    if (!ids.length) return;
    try {
      await api('/api/team?resource=mail', { method: 'DELETE', body: { ids } });
      flash(ids.length > 1 ? `${ids.length} conversations deleted forever.` : 'Deleted forever.');
      setChecked(new Set());
      setSelectedId(null);
      await list.reload(true);
    } catch (err) {
      flash(errMsg(err));
    }
  };

  const bulkMarkRead = async (read: boolean) => {
    const ids = bulkIds();
    if (!ids.length) return;
    try {
      await api('/api/team?resource=mail', { method: 'PUT', body: { ids, read } });
      window.dispatchEvent(new Event('mail-changed'));
      await list.reload(true);
    } catch (err) {
      flash(errMsg(err));
    }
  };

  // ---- Mail sync ----
  const handleSync = async () => {
    setSyncing(true);
    setSyncMsg(null);
    try {
      const result = await api<{ ok: boolean; skipped: boolean; imported: number; account?: { connected: boolean; error?: string | null } }>(
        '/api/team?resource=mail',
        { method: 'POST', body: { action: 'sync' } }
      );
      if (result.skipped) {
        setSyncMsg('No mailbox connected. Add a domain email account to sync mail.');
      } else if (result.account?.error) {
        setSyncMsg(result.account.error);
      } else {
        setSyncMsg(`Mail synced. ${result.imported} new message(s).`);
        setConnected(true);
      }
      window.dispatchEvent(new Event('mail-changed'));
      await list.reload(true);
      await emailAccounts.reload(true);
    } catch (err) {
      setSyncMsg('Sync failed: ' + (err instanceof Error ? err.message : String(err)));
      setConnected(false);
    } finally {
      setSyncing(false);
    }
    setLastSyncAt(new Date().toLocaleTimeString());
  };

  // ---- Connection health check ----
  const checkConnection = async () => {
    try {
      // Check if we have active email accounts
      const accounts = await api<{ accounts: Array<{ active: boolean }>; domain: string }>('/api/email-accounts');
      const hasActive = (accounts.accounts || []).some((a) => a.active);
      if (hasActive) {
        // Try a quick sync to verify the connection works
        const result = await api<{ ok: boolean; skipped: boolean; account?: { connected: boolean; error?: string | null } }>(
          '/api/team?resource=mail',
          { method: 'POST', body: { action: 'sync' } }
        );
        if (result.skipped) {
          setConnected(false);
        } else if (result.account?.error) {
          setConnected(false);
        } else {
          setConnected(true);
        }
      } else {
        setConnected(false);
      }
    } catch {
      setConnected(false);
    }
  };

  // Initial connection check + periodic health check every 30 seconds
  useEffect(() => {
    checkConnection();
    const interval = window.setInterval(checkConnection, 30000);
    return () => window.clearInterval(interval);
  }, []);

  // ---- Email account handlers ----
  const emailDomain = emailAccounts.data?.domain || '180news.co.za';

  const addEmailAccount = async () => {
    setEmailFields({});
    setAddingEmail(true);
    try {
      const created = await api<EmailAccountRow>('/api/email-accounts', {
        method: 'POST',
        body: { local_part: newLocalPart.trim(), display_name: newDisplayName.trim(), forward_to_user_id: null },
      });
      emailAccounts.setData((prev) => (prev ? { ...prev, accounts: [...prev.accounts, created] } : prev));
      flash('' + newLocalPart.trim() + '@' + emailDomain + ' created.');
      setNewLocalPart('');
      setNewDisplayName('');
    } catch (e) {
      if (e instanceof ApiError && e.fields) setEmailFields(e.fields);
      flash(errMsg(e));
    } finally {
      setAddingEmail(false);
    }
  };

  const toggleEmailActive = async (acc: EmailAccountRow) => {
    setBusyEmailId(acc.id);
    try {
      const updated = await api<EmailAccountRow>('/api/email-accounts', { method: 'PUT', body: { id: acc.id, active: !acc.active } });
      emailAccounts.setData((prev) => (prev ? { ...prev, accounts: prev.accounts.map((a) => (a.id === acc.id ? updated : a)) } : prev));
    } catch (e) {
      flash(errMsg(e));
    } finally {
      setBusyEmailId(null);
    }
  };

  const removeEmailAccount = async (acc: EmailAccountRow) => {
    setBusyEmailId(acc.id);
    try {
      await api('/api/email-accounts', { method: 'DELETE', body: { id: acc.id } });
      emailAccounts.setData((prev) => (prev ? { ...prev, accounts: prev.accounts.filter((a) => a.id !== acc.id) } : prev));
      flash('' + acc.email + ' removed.');
    } catch (e) {
      flash(errMsg(e));
    } finally {
      setBusyEmailId(null);
    }
  };

  const reply = () => {
    if (!selected) return;
    openCompose({
      to: box === 'sent' ? selected.to_email : selected.from_email,
      subject: selected.subject.startsWith('Re:') ? selected.subject : `Re: ${selected.subject}`,
      body: `\n\n—\nOn ${fmtDate(selected.created_at)}, ${selected.from_name} wrote:\n${selected.body}`,
    });
  };

  const replyAll = () => {
    if (!selected) return;
    const ccParts = [selected.cc_email, selected.from_email].filter(Boolean);
    openCompose({
      to: box === 'sent' ? selected.to_email : selected.from_email,
      subject: selected.subject.startsWith('Re:') ? selected.subject : `Re: ${selected.subject}`,
      body: `\n\n—\nOn ${fmtDate(selected.created_at)}, ${selected.from_name} wrote:\n${selected.body}`,
      cc: ccParts.join(', '),
    });
  };

  const unreadInboxCount = useMemo(
    () => (box === 'inbox' ? items.filter((m) => !m.read).length : 0),
    [items, box]
  );

  const inTrashOrArchive = box === 'trash' || box === 'archive';
  const hasSelection = checked.size > 0 || selectedId !== null;

  return (
    <>
      {/* Gmail-style top bar: hamburger menu toggle + search + refresh */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 items-center gap-3">
          <button
            type="button"
            onClick={() => setFoldersOpen((v) => !v)}
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-off hover:bg-wash hover:text-ink"
            aria-label={foldersOpen ? 'Hide folder menu' : 'Show folder menu'}
            aria-expanded={foldersOpen}
            title={foldersOpen ? 'Hide folder menu' : 'Show folder menu'}
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="relative flex-1 max-w-xl">
            <Search className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-off" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search mail"
              className="h-12 w-full rounded-full border border-transparent bg-wash pr-5 pl-12 text-[16px] text-ink outline-none focus:border-navy focus:bg-paper focus:ring-2 focus:ring-navy/15"
            />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" className="h-11 shrink-0 px-5" icon={<RefreshCw className="h-4 w-4" />} onClick={refresh}>
            Refresh
          </Button>
          <Button variant="outline" className="h-11 shrink-0 px-5" icon={<RefreshCw className="h-4 w-4" />} onClick={handleSync} loading={syncing}>
            Sync
          </Button>
          <div className="flex items-center gap-2" title={connected ? 'Connected & synced' : 'Not connected'}>
            <span className="text-xs font-medium text-muted">
              {connected ? 'Connected' : 'Disconnected'}
            </span>
            <span
              className={
                'inline-block h-3 w-3 rounded-full ' +
                (connected
                  ? 'bg-emerald-500 animate-pulse shadow-[0_0_8px_2px_rgba(16,185,129,0.5)]'
                  : 'bg-red-500 shadow-[0_0_6px_2px_rgba(239,68,68,0.4)]'
              )
            }
          />
          </div>
        </div>
      </div>

      <div className="flex items-start gap-4">
        {/* Folder rail — matches Gmail's own menu: Inbox, Starred, Sent, Drafts, Archive, Trash.
            Collapses to width 0 when the hamburger is toggled, and slides back when requested. */}
        <div
          className={cn(
            'shrink-0 overflow-hidden transition-[width,opacity] duration-200 ease-in-out',
            'w-[260px] opacity-100 lg:w-[260px] lg:opacity-100',
            foldersOpen ? 'w-[260px] opacity-100' : 'w-0 opacity-0'
          )}
        >
          <div className="w-[260px]">
            <button
              type="button"
              onClick={() => openCompose()}
              className="flex h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand text-[16px] font-bold text-white shadow-lg transition-shadow hover:shadow-xl"
            >
              <PenLine className="h-5 w-5" /> Compose
            </button>

            <div className="mt-4">
              <p className="mb-2 px-2 text-[11px] font-bold uppercase tracking-wider text-muted">Folders</p>
              <Card className="overflow-hidden rounded-xl p-1.5">
                <ul className="space-y-0.5">
                {FOLDERS.map((f) => {
                  const Icon = f.icon;
                  const isActive = box === f.id;
                  return (
                    <li key={f.id}>
                      <button
                        type="button"
                        onClick={() => setBox(f.id)}
                        className={cn(
                          'flex w-full cursor-pointer items-center gap-3 rounded-r-full px-4 py-3 text-left text-[15px] font-medium whitespace-nowrap',
                          isActive ? 'bg-brand-tint font-bold text-brand' : 'text-body hover:bg-wash'
                        )}
                      >
                        <Icon className={cn('h-5 w-5 shrink-0', isActive && 'fill-current')} strokeWidth={isActive ? 0 : 2} />
                        <span className="flex-1">{f.label}</span>
                        {f.id === 'inbox' && unreadInboxCount > 0 && (
                          <span className="text-[12px] font-bold text-ink">{unreadInboxCount}</span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
              </Card>
            </div>

            {/* Domain email accounts */}
            <div className="mt-5 px-1">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
                  Domain email @ {emailDomain}
                </p>
                <span className="text-[11px] text-off">
                  {(emailAccounts.data?.accounts || []).length} account{(emailAccounts.data?.accounts || []).length === 1 ? '' : 's'}
                </span>
              </div>
              {syncMsg && (
                <p className="mb-2 rounded-lg border border-line bg-paper px-3 py-1.5 text-[12px] text-off">{syncMsg}</p>
              )}

              <div className="space-y-2 rounded-xl border border-line bg-wash p-3">
                <Input
                  placeholder="Local part (e.g. sport)"
                  value={newLocalPart}
                  onChange={(e) => setNewLocalPart(e.target.value)}
                  error={emailFields.local_part}
                  className="h-11 text-[14px]"
                />
                {newLocalPart && (
                  <p className="text-[12px] text-off">{'→'} {newLocalPart.trim().toLowerCase()}@{emailDomain}</p>
                )}
                <div className="flex gap-2">
                  <Input
                    placeholder="Display name"
                    value={newDisplayName}
                    onChange={(e) => setNewDisplayName(e.target.value)}
                    error={emailFields.display_name}
                    className="h-11 flex-1 text-[14px]"
                  />
                  <Button
                    size="sm"
                    icon={<Plus className="h-4 w-4" />}
                    loading={addingEmail}
                    onClick={addEmailAccount}
                    disabled={!newLocalPart.trim()}
                    className="h-11 px-4"
                  >
                    Add
                  </Button>
                </div>
              </div>

              {emailAccounts.loading && !emailAccounts.data ? (
                <Spinner label="Loading accounts" />
              ) : emailAccounts.error ? (
                <ErrorBox message={emailAccounts.error} onRetry={() => emailAccounts.reload()} />
              ) : !(emailAccounts.data?.accounts || []).length ? (
                <p className="mt-2 text-[12px] text-off">
                  No domain emails yet. Add one above to create a mailbox on @{emailDomain}.
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {(emailAccounts.data?.accounts || []).map((acc) => (
                    <li
                      key={acc.id}
                      className="flex items-center gap-2 rounded-xl border border-line bg-paper px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-[13px] font-bold text-ink">{acc.email}</span>
                          <Badge tone={acc.active ? 'published' : 'wash'}>
                            {acc.active ? 'Active' : 'Paused'}
                          </Badge>
                        </div>
                        {acc.display_name && (
                          <span className="text-[12px] text-muted">{acc.display_name}</span>
                        )}
                        {acc.active && (
                          <span className="text-[11px] text-muted">
                            IMAP: imap.{emailDomain} · SMTP: smtp.{emailDomain}:465
                          </span>
                        )}
                        {acc.forward_to_name && (
                          <span className="text-[11px] text-off">{'→'} {acc.forward_to_name}</span>
                        )}
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyEmailId === acc.id}
                        onClick={() => toggleEmailActive(acc)}
                        className="h-8 px-3 text-[12px]"
                      >
                        {acc.active ? 'Pause' : 'Resume'}
                      </Button>
                      <button
                        type="button"
                        disabled={busyEmailId === acc.id}
                        onClick={() => removeEmailAccount(acc)}
                        className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-red-600 hover:bg-red-50"
                        aria-label={"Delete " + acc.email}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        {!foldersOpen && (
          <button
            type="button"
            onClick={() => openCompose()}
            className="flex h-14 w-14 shrink-0 cursor-pointer items-center justify-center rounded-2xl bg-brand text-white shadow-lg transition-shadow hover:shadow-xl"
            aria-label="Compose"
            title="Compose"
          >
            <PenLine className="h-5 w-5" />
          </button>
        )}

        {/* Message list + reading pane — side by side like Gmail, and they
            grow to fill the space the folder menu frees up when it's hidden. */}
        <div className="grid flex-1 gap-4 lg:grid-cols-[1.4fr_1fr]">
          <Card className="min-h-[600px] overflow-hidden rounded-xl">
          {/* Gmail list toolbar: select-all + bulk actions once something is checked */}
          <div className="flex items-center gap-1.5 border-b border-line px-4 py-2">
            <button
              type="button"
              onClick={toggleCheckAll}
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-off hover:bg-wash hover:text-ink"
              aria-label={allChecked ? 'Deselect all' : 'Select all'}
            >
              {allChecked ? <CheckSquare className="h-5 w-5 text-navy" /> : <Square className="h-5 w-5" />}
            </button>
            {checked.size > 0 ? (
              <>
                {inTrashOrArchive ? (
                  <button type="button" onClick={bulkRestore} className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-off hover:bg-wash hover:text-ink" aria-label="Move to inbox">
                    <ArchiveRestore className="h-5 w-5" />
                  </button>
                ) : (
                  <button type="button" onClick={bulkArchive} className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-off hover:bg-wash hover:text-ink" aria-label="Archive">
                    <Archive className="h-5 w-5" />
                  </button>
                )}
                {box === 'trash' ? (
                  <button type="button" onClick={bulkDeleteForever} className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-off hover:bg-wash hover:text-brand" aria-label="Delete forever">
                    <Trash2 className="h-5 w-5" />
                  </button>
                ) : (
                  <button type="button" onClick={bulkTrash} className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-off hover:bg-wash hover:text-brand" aria-label="Move to trash">
                    <Trash2 className="h-5 w-5" />
                  </button>
                )}
                <span className="mx-1 h-6 w-px bg-line" />
                <button type="button" onClick={() => bulkMarkRead(true)} className="flex h-10 shrink-0 cursor-pointer items-center rounded-lg px-3 text-xs font-bold text-muted hover:bg-wash hover:text-ink">
                  Mark read
                </button>
                <button type="button" onClick={() => bulkMarkRead(false)} className="flex h-10 shrink-0 cursor-pointer items-center rounded-lg px-3 text-xs font-bold text-muted hover:bg-wash hover:text-ink">
                  Mark unread
                </button>
                <span className="ml-auto pr-3 text-xs font-bold text-muted">{checked.size} selected</span>
              </>
            ) : (
              <span className="px-3 text-xs font-bold tracking-wide text-off uppercase">
                {FOLDERS.find((f) => f.id === box)?.label}
              </span>
            )}
          </div>

          {list.loading ? (
            <Spinner label="Loading mail" />
          ) : list.error ? (
            <ErrorBox message={list.error} onRetry={() => list.reload()} />
          ) : items.length === 0 ? (
            <Empty
              icon={<MailIcon className="h-8 w-8" />}
              title={
                box === 'inbox' ? 'Inbox is empty'
                : box === 'starred' ? 'Nothing starred yet'
                : box === 'sent' ? 'No sent mail yet'
                : box === 'drafts' ? 'No drafts'
                : box === 'archive' ? 'No archived mail'
                : 'Trash is empty'
              }
            />
          ) : (
            <ul className="divide-y divide-line">
              {items.map((m) => {
                const unread = !m.read && box === 'inbox';
                const peerName = box === 'sent' || box === 'drafts' ? m.to_name || m.to_email || '(no recipient)' : m.from_name || m.from_email;
                const isChecked = checked.has(m.id);
                return (
                  <li key={m.id}>
                    <div
                      onClick={() => openMsg(m)}
                      className={cn(
                        'flex w-full cursor-pointer items-start gap-2 px-4 py-3.5 hover:shadow-[inset_1px_0_0_#dadce0,inset_-1px_0_0_#dadce0,0_1px_2px_0_rgba(60,64,67,.3)]',
                        selectedId === m.id && 'bg-navy-tint/40',
                        unread && !isChecked && 'bg-navy-tint/15'
                      )}
                    >
                      <button
                        type="button"
                        onClick={(e) => toggleCheck(m.id, e)}
                        className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center text-off hover:text-ink"
                        aria-label="Select"
                      >
                        {isChecked ? <CheckSquare className="h-5 w-5 text-navy" /> : <Square className="h-5 w-5" />}
                      </button>
                      {!m.draft && (
                        <button
                          type="button"
                          aria-label={m.starred ? 'Unstar' : 'Star'}
                          onClick={(e) => toggleStar(m, e)}
                          className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center text-off hover:text-amber-500"
                        >
                          <Star className={cn('h-5 w-5', m.starred && 'fill-amber-400 text-amber-500')} />
                        </button>
                      )}
                      <Avatar name={peerName} />
                      <div className="ml-2 min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className={cn('truncate text-[15px]', unread ? 'font-bold text-ink' : 'text-body')}>{peerName}</span>
                          <span className="shrink-0 text-[13px] text-off">{fmtDate(m.updated_at || m.created_at)}</span>
                        </div>
                        <p className={cn('truncate text-[15px]', unread ? 'font-bold text-ink' : 'text-body')}>
                          {m.draft && <span className="text-brand">Draft · </span>}
                          {m.subject || '(no subject)'}
                          <span className="font-normal text-muted"> — {m.body.replace(/\s+/g, ' ').slice(0, 120)}</span>
                        </p>
                        <p className="mt-1 line-clamp-2 text-[14px] leading-snug text-muted">{m.body.replace(/\s+/g, ' ')}</p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* Reading pane / compose */}
        <div className="space-y-4">
          {compose && (
            <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-[8vh] overflow-y-auto">
            <Card className="w-full max-w-2xl overflow-hidden rounded-2xl p-0 shadow-2xl">
              <div className="sticky top-0 flex items-center justify-between bg-navy-deep px-5 py-3 text-white">
                <h2 className="text-base font-bold">New Message</h2>
                <button type="button" onClick={discardDraft} className="cursor-pointer text-white/80 hover:text-white" aria-label="Discard draft">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <form onSubmit={send} className="space-y-0" noValidate>
                <div className="border-b border-line px-4">
                  <input
                    type="email"
                    value={toEmail}
                    onChange={(e) => { setToEmail(e.target.value); setShowToSuggest(true); }}
                    onFocus={() => setShowToSuggest(true)}
                    placeholder="To"
                    className="h-12 w-full border-0 bg-transparent px-0 text-[15px] text-ink outline-none placeholder:text-off"
                    autoComplete="off"
                  />
                  {showToSuggest && toEmail.trim() && (
                    <div ref={toSuggestRef} className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-lg border border-line bg-paper shadow-lg">
                      {recipients
                        .filter(([email]) => email.toLowerCase().includes(toEmail.toLowerCase().trim()))
                        .slice(0, 8)
                        .map(([email, label]) => (
                          <button
                            type="button"
                            key={email}
                            onClick={() => { setToEmail(email); setShowToSuggest(false); }}
                            className="flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left text-[13px] text-ink hover:bg-wash"
                          >
                            <span className="font-medium">{label}</span>
                            <span className="text-[11px] text-off">{email}</span>
                          </button>
                        ))}
                      {recipients.filter(([email]) => email.toLowerCase().includes(toEmail.toLowerCase().trim())).length === 0 && (
                        <p className="px-3 py-2 text-[12px] text-off">No matches. Type any email address.</p>
                      )}
                    </div>
                  )}
                </div>
                <div className="border-b border-line px-4">
                  <input
                    type="email"
                    value={ccEmail}
                    onChange={(e) => { setCcEmail(e.target.value); setShowCcSuggest(true); }}
                    onFocus={() => setShowCcSuggest(true)}
                    placeholder="Cc"
                    className="h-12 w-full border-0 bg-transparent px-0 text-[15px] text-ink outline-none placeholder:text-off"
                    autoComplete="off"
                  />
                  {showCcSuggest && ccEmail.trim() && (
                    <div ref={ccSuggestRef} className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-lg border border-line bg-paper shadow-lg">
                      {recipients
                        .filter(([email]) => email.toLowerCase().includes(ccEmail.toLowerCase().trim()))
                        .slice(0, 8)
                        .map(([email, label]) => (
                          <button
                            type="button"
                            key={email}
                            onClick={() => { setCcEmail(email); setShowCcSuggest(false); }}
                            className="flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left text-[13px] text-ink hover:bg-wash"
                          >
                            <span className="font-medium">{label}</span>
                            <span className="text-[11px] text-off">{email}</span>
                          </button>
                        ))}
                      {recipients.filter(([email]) => email.toLowerCase().includes(ccEmail.toLowerCase().trim())).length === 0 && (
                        <p className="px-3 py-2 text-[12px] text-off">No matches. Type any email address.</p>
                      )}
                    </div>
                  )}
                </div>
                <div className="border-b border-line px-4">
                  <input
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Subject"
                    className="h-12 w-full border-0 bg-transparent px-0 text-[15px] font-bold text-ink outline-none placeholder:text-off placeholder:font-normal"
                  />
                  {fields.subject && <p className="pb-1.5 text-xs font-bold text-brand">{fields.subject}</p>}
                </div>
                <textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Compose email"
                  rows={18}
                  className="w-full resize-none border-0 bg-transparent px-5 py-4 text-[16px] leading-relaxed text-ink outline-none placeholder:text-off"
                />
                {fields.body && <p className="px-4 pb-2 text-xs font-bold text-brand">{fields.body}</p>}
                <div className="flex items-center gap-2 border-t border-line bg-wash px-5 py-3.5">
                  <Button
                    type="button"
                    variant="outline"
                    icon={<Paperclip className="h-4 w-4" />}
                    onClick={handleAttachment}
                    disabled={busy}
                    title="Attach file (max 20 MB, up to 5 files)"
                    className="h-10"
                  >
                    Attach
                  </Button>
                  <Button type="submit" loading={busy} icon={<Send className="h-4 w-4" />} className="h-10 px-6">
                    Send
                  </Button>
                  <button
                    type="button"
                    onClick={discardDraft}
                    className="ml-auto flex h-10 w-10 cursor-pointer items-center justify-center text-off hover:bg-line hover:text-brand"
                    aria-label="Discard draft"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </form>
            </Card>
            </div>
          )}

          {selected && !compose && (
            <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-[6vh] overflow-y-auto">
            <Card className="w-full max-w-3xl rounded-2xl p-8 shadow-2xl">
              <div className="mb-5 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => setSelectedId(null)} className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-off hover:bg-wash hover:text-ink lg:hidden" aria-label="Back">
                  <ChevronLeft className="h-5 w-5" />
                </button>
                {inTrashOrArchive ? (
                  <button type="button" onClick={bulkRestore} className="flex h-8 w-8 cursor-pointer items-center justify-center text-off hover:bg-wash hover:text-ink" aria-label="Move to inbox">
                    <ArchiveRestore className="h-4 w-4" />
                  </button>
                ) : (
                  <button type="button" onClick={bulkArchive} className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-off hover:bg-wash hover:text-ink" aria-label="Archive">
                    <Archive className="h-4 w-4" />
                  </button>
                )}
                {box === 'trash' ? (
                  <button type="button" onClick={bulkDeleteForever} className="flex h-8 w-8 cursor-pointer items-center justify-center text-off hover:bg-wash hover:text-brand" aria-label="Delete forever">
                    <Trash2 className="h-4 w-4" />
                  </button>
                ) : (
                  <button type="button" onClick={bulkTrash} className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-off hover:bg-wash hover:text-brand" aria-label="Move to trash">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => toggleStar(selected, e)}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center text-off hover:text-amber-500"
                  aria-label="Toggle star"
                >
                  <Star className={cn('h-4 w-4', selected.starred && 'fill-amber-400 text-amber-500')} />
                </button>
                {hasSelection && <span className="ml-auto text-xs text-off">{fmtDate(selected.updated_at || selected.created_at)}</span>}
              </div>
              <div className="flex items-start gap-4">
                <Avatar name={box === 'sent' ? selected.to_name || selected.to_email : selected.from_name || selected.from_email} />
                <div className="min-w-0 flex-1">
                  <h2 className="text-3xl font-bold text-ink">{selected.subject || '(no subject)'}</h2>
                  <p className="mt-3 text-[16px] text-muted">
                    <span className="font-bold text-ink">{selected.from_name}</span>{' '}
                    <a className="text-navy hover:underline" href={`mailto:${selected.from_email}`}>
                      &lt;{selected.from_email}&gt;
                    </a>
                  </p>
                  <p className="text-[16px] text-muted">
                    to{' '}
                    <a className="text-navy hover:underline" href={`mailto:${selected.to_email}`}>
                      {selected.to_name || selected.to_email}
                    </a>
                  </p>
                  {selected.cc_email && (
                    <p className="text-[16px] text-muted">
                      cc{' '}
                      <a className="text-navy hover:underline" href={`mailto:${selected.cc_email}`}>
                        {selected.cc_email}
                      </a>
                    </p>
                  )}
                </div>
              </div>
              <div className="mt-8 whitespace-pre-wrap break-words text-[16px] leading-relaxed text-body">{selected.body}</div>
              <div className="mt-8 flex flex-wrap gap-3">
                <Button variant="outline" icon={<Reply className="h-4 w-4" />} onClick={reply} className="h-10 px-5">Reply</Button>
                <Button variant="outline" icon={<Undo2 className="h-4 w-4" />} onClick={replyAll} className="h-10 px-5">Reply All</Button>
                <Button variant="outline" icon={<Undo2 className="h-4 w-4" />} onClick={() => setSelectedId(null)} className="h-10 px-5">Close</Button>
              </div>
            </Card>
            </div>
          )}

        </div>
        </div>
      </div>
      {toast && <Toast message={toast} />}
    </>
  );
}
