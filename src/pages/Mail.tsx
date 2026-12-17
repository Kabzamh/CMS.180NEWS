import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Mail as MailIcon, Send, Inbox, PenLine, Star, Reply, Trash2, FileText, Archive,
  Search, RefreshCw, CheckSquare, Square, X, ArchiveRestore, Undo2, Menu,
  Minus, Maximize2,
} from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { api, ApiError, errMsg } from '../lib/api';
import supabase from '../lib/supabase';
import { useDebounced } from '../hooks/useLoad';
import { useSearchParams } from 'react-router-dom';
import {
  Card, Button, Select, Spinner, ErrorBox, Toast, Empty, fmtDate, cn,
} from '../components/ui';

interface MailMsg {
  id: number;
  from_name: string;
  from_email: string;
  to_name: string;
  to_email: string;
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
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [draftId, setDraftId] = useState<number | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [composeMinimized, setComposeMinimized] = useState(false);
  const saveDraftTimer = useRef<number | null>(null);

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

  const items = useMemo(() => list.data?.items || [], [list.data]);
  const selected = items.find((m) => m.id === selectedId) || null;
  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const refresh = () => list.reload(true);

  const openCompose = (prefill?: { to?: string; subject?: string; body?: string; draftId?: number }) => {
    setToEmail(prefill?.to || '');
    setSubject(prefill?.subject || '');
    setBody(prefill?.body || '');
    setDraftId(prefill?.draftId ?? null);
    setFields({});
    setCompose(true);
    setComposeMinimized(false);
    setSelectedId(null);
  };

  const closeCompose = () => {
    setCompose(false);
    setComposeMinimized(false);
    setDraftId(null);
  };

  // Esc closes the reading pop-up, same as Gmail.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedId !== null) setSelectedId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId]);

  // Deep links from the new-mail pop-up and desktop notifications:
  // /mail?folder=inbox&m=123 opens the reading popup, ?compose=1 starts a
  // new message. The parameters are spent in one pass, so navigating here
  // again with fresh ones still works.
  const [params, setParams] = useSearchParams();
  const pendingOpen = useRef<number | null>(null);
  useEffect(() => {
    const folder = params.get('folder');
    const m = params.get('m');
    const composeParam = params.get('compose');
    // Deep links arrive from outside; adopting the folder the URL asks for
    // is the one sync setState here — React's own URL-to-state pattern.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (folder && FOLDERS.some((f) => f.id === folder) && folder !== box) setBox(folder as Box);
    if (m && /^\d+$/.test(m)) pendingOpen.current = Number(m);
    if (composeParam === '1') {
      setToEmail('');
      setSubject('');
      setBody('');
      setDraftId(null);
      setFields({});
      setCompose(true);
      setComposeMinimized(false);
      setSelectedId(null);
    }
    if (folder || m || composeParam) setParams(new URLSearchParams(), { replace: true });
  }, [params, box, setParams]);

  // The message may be in a folder that only just started loading; open it
  // once the list has settled, or give up cleanly if it is not there.
  useEffect(() => {
    if (pendingOpen.current == null || list.loading || !list.data) return;
    const target = pendingOpen.current;
    pendingOpen.current = null;
    const found = items.find((m) => m.id === target);
    if (found) setSelectedId(found.id);
  }, [list.loading, list.data, items]);

  // Autosave to Drafts while composing — the same quiet background save
  // Gmail does the moment you start typing a message.
  useEffect(() => {
    if (!compose) return;
    if (!toEmail.trim() && !subject.trim() && !body.trim()) return;
    if (saveDraftTimer.current) window.clearTimeout(saveDraftTimer.current);
    saveDraftTimer.current = window.setTimeout(async () => {
      try {
        if (draftId) {
          await api('/api/mail', { method: 'PUT', body: { id: draftId, to_email: toEmail, subject, body } });
        } else {
          const row = await api<MailMsg>('/api/mail', { method: 'POST', body: { draft: true, to_email: toEmail, subject, body } });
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
  }, [toEmail, subject, body, compose]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFields({});
    try {
      await api('/api/mail', { method: 'POST', body: { to_email: toEmail, subject, body, draft_id: draftId } });
      // Saved to Sent — now put it on the wire; a delivery failure is said out loud.
      let deliveryError: string | null = null;
      try {
        const token = (await supabase.auth.getSession()).data.session?.access_token ?? null;
        const resp = await fetch('/api/mail-send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({ to: toEmail, subject, body }),
        });
        const data = (await resp.json().catch(() => null)) as { error?: string } | null;
        if (!resp.ok || (data && data.error)) deliveryError = (data && data.error) || `Delivery failed (HTTP ${resp.status}).`;
      } catch {
        deliveryError = 'The mail server could not be reached.';
      }
      flash(deliveryError ? `Saved in Sent — but delivery failed: ${deliveryError}` : 'Message sent.');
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
        await api('/api/mail', { method: 'DELETE', body: { id: draftId } });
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
    // Don't lose an in-progress message — dock it instead of closing it,
    // the same way Gmail keeps your compose pop-up around while you read.
    if (compose) setComposeMinimized(true);
    if (!m.read && box === 'inbox') {
      try {
        await api('/api/mail', { method: 'PUT', body: { id: m.id, read: true } });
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
      await api('/api/mail', { method: 'PUT', body: { id: m.id, starred: !m.starred } });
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
      await api('/api/mail', { method: 'PUT', body: { ids, archived: true } });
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
      await api('/api/mail', { method: 'PUT', body: { ids, deleted: true } });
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
      await api('/api/mail', { method: 'PUT', body: { ids, deleted: false, archived: false } });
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
      await api('/api/mail', { method: 'DELETE', body: { ids } });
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
      await api('/api/mail', { method: 'PUT', body: { ids, read } });
      window.dispatchEvent(new Event('mail-changed'));
      await list.reload(true);
    } catch (err) {
      flash(errMsg(err));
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

  const unreadInboxCount = useMemo(
    () => (box === 'inbox' ? items.filter((m) => !m.read).length : 0),
    [items, box]
  );

  const inTrashOrArchive = box === 'trash' || box === 'archive';

  return (
    <>
      {/* Gmail-style top bar: hamburger menu toggle + search + refresh */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 items-center gap-2">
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
          <div className="relative max-w-xl flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-off" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search mail"
              className="h-11 w-full rounded-full border border-transparent bg-wash pr-4 pl-10 text-[15px] text-ink outline-none focus:border-navy focus:bg-paper focus:ring-2 focus:ring-navy/15"
            />
          </div>
        </div>
        <Button variant="outline" className="h-10 shrink-0" icon={<RefreshCw className="h-4 w-4" />} onClick={refresh}>
          Refresh
        </Button>
      </div>

      <div className="flex items-start gap-4">
        {/* Folder rail — matches Gmail's own menu: Inbox, Starred, Sent, Drafts, Archive, Trash.
            Collapses to width 0 when the hamburger is toggled, and slides back when requested. */}
        <div
          className={cn(
            'shrink-0 overflow-hidden transition-[width,opacity] duration-200 ease-in-out',
            foldersOpen ? 'w-[200px] opacity-100' : 'w-0 opacity-0'
          )}
        >
          <div className="w-[200px]">
            <button
              type="button"
              onClick={() => openCompose()}
              className="mb-3 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand text-[15px] font-bold text-white shadow-md transition-shadow hover:shadow-lg"
            >
              <PenLine className="h-4 w-4" /> Compose
            </button>
            <Card className="h-fit overflow-hidden rounded-xl p-1.5">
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
                          'flex w-full cursor-pointer items-center gap-3 rounded-r-full px-3 py-2 text-left text-[14px] font-medium whitespace-nowrap',
                          isActive ? 'bg-brand-tint font-bold text-brand' : 'text-body hover:bg-wash'
                        )}
                      >
                        <Icon className={cn('h-[18px] w-[18px] shrink-0', isActive && 'fill-current')} strokeWidth={isActive ? 0 : 2} />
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
        </div>

        {!foldersOpen && (
          <button
            type="button"
            onClick={() => openCompose()}
            className="flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-full bg-brand text-white shadow-md transition-shadow hover:shadow-lg"
            aria-label="Compose"
            title="Compose"
          >
            <PenLine className="h-4 w-4" />
          </button>
        )}

        {/* Message list — reading a message or writing one opens its own
            pop-up window on top of this, like a real mail client. */}
        <div className="flex-1">
        <Card className="min-h-[460px] overflow-hidden rounded-xl">
          {/* Gmail list toolbar: select-all + bulk actions once something is checked */}
          <div className="flex items-center gap-1 border-b border-line px-2 py-1.5">
            <button
              type="button"
              onClick={toggleCheckAll}
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center text-off hover:bg-wash hover:text-ink"
              aria-label={allChecked ? 'Deselect all' : 'Select all'}
            >
              {allChecked ? <CheckSquare className="h-[18px] w-[18px] text-navy" /> : <Square className="h-[18px] w-[18px]" />}
            </button>
            {checked.size > 0 ? (
              <>
                {inTrashOrArchive ? (
                  <button type="button" onClick={bulkRestore} className="flex h-9 w-9 cursor-pointer items-center justify-center text-off hover:bg-wash hover:text-ink" aria-label="Move to inbox">
                    <ArchiveRestore className="h-[18px] w-[18px]" />
                  </button>
                ) : (
                  <button type="button" onClick={bulkArchive} className="flex h-9 w-9 cursor-pointer items-center justify-center text-off hover:bg-wash hover:text-ink" aria-label="Archive">
                    <Archive className="h-[18px] w-[18px]" />
                  </button>
                )}
                {box === 'trash' ? (
                  <button type="button" onClick={bulkDeleteForever} className="flex h-9 w-9 cursor-pointer items-center justify-center text-off hover:bg-wash hover:text-brand" aria-label="Delete forever">
                    <Trash2 className="h-[18px] w-[18px]" />
                  </button>
                ) : (
                  <button type="button" onClick={bulkTrash} className="flex h-9 w-9 cursor-pointer items-center justify-center text-off hover:bg-wash hover:text-brand" aria-label="Move to trash">
                    <Trash2 className="h-[18px] w-[18px]" />
                  </button>
                )}
                <span className="mx-1 h-5 w-px bg-line" />
                <button type="button" onClick={() => bulkMarkRead(true)} className="flex h-9 shrink-0 cursor-pointer items-center px-2 text-xs font-bold text-muted hover:bg-wash hover:text-ink">
                  Mark read
                </button>
                <button type="button" onClick={() => bulkMarkRead(false)} className="flex h-9 shrink-0 cursor-pointer items-center px-2 text-xs font-bold text-muted hover:bg-wash hover:text-ink">
                  Mark unread
                </button>
                <span className="ml-auto pr-2 text-xs font-bold text-muted">{checked.size} selected</span>
              </>
            ) : (
              <span className="px-2 text-xs font-bold tracking-wide text-off uppercase">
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
                        'flex w-full cursor-pointer items-center gap-1 px-2 py-2.5 hover:shadow-[inset_1px_0_0_#dadce0,inset_-1px_0_0_#dadce0,0_1px_2px_0_rgba(60,64,67,.3)]',
                        selectedId === m.id && 'bg-navy-tint/40',
                        unread && !isChecked && 'bg-navy-tint/15'
                      )}
                    >
                      <button
                        type="button"
                        onClick={(e) => toggleCheck(m.id, e)}
                        className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center text-off hover:text-ink"
                        aria-label="Select"
                      >
                        {isChecked ? <CheckSquare className="h-4 w-4 text-navy" /> : <Square className="h-4 w-4" />}
                      </button>
                      {!m.draft && (
                        <button
                          type="button"
                          aria-label={m.starred ? 'Unstar' : 'Star'}
                          onClick={(e) => toggleStar(m, e)}
                          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center text-off hover:text-amber-500"
                        >
                          <Star className={cn('h-4 w-4', m.starred && 'fill-amber-400 text-amber-500')} />
                        </button>
                      )}
                      <Avatar name={peerName} />
                      <div className="ml-2 min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className={cn('truncate text-[14px]', unread ? 'font-bold text-ink' : 'text-body')}>{peerName}</span>
                          <span className="shrink-0 text-xs text-off">{fmtDate(m.updated_at || m.created_at)}</span>
                        </div>
                        <p className={cn('truncate text-[14px]', unread ? 'font-bold text-ink' : 'text-body')}>
                          {m.draft && <span className="text-brand">Draft · </span>}
                          {m.subject || '(no subject)'}
                          <span className="font-normal text-muted"> — {m.body.replace(/\s+/g, ' ')}</span>
                        </p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        </div>
      </div>

      {/* Reading pop-up — a centered window with its own backdrop, the way
          double-clicking a message opens a separate window in a desktop
          mail client. Esc, the backdrop, or Close all dismiss it. */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-3 backdrop-blur-sm sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Read message"
          onClick={() => setSelectedId(null)}
        >
          <div
            className="flex max-h-[92vh] w-[96vw] max-w-7xl flex-col overflow-hidden rounded-xl bg-paper shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-1 border-b border-line bg-wash px-3 py-2">
              {inTrashOrArchive ? (
                <button type="button" onClick={bulkRestore} className="flex h-8 w-8 cursor-pointer items-center justify-center text-off hover:bg-line hover:text-ink" aria-label="Move to inbox">
                  <ArchiveRestore className="h-4 w-4" />
                </button>
              ) : (
                <button type="button" onClick={bulkArchive} className="flex h-8 w-8 cursor-pointer items-center justify-center text-off hover:bg-line hover:text-ink" aria-label="Archive">
                  <Archive className="h-4 w-4" />
                </button>
              )}
              {box === 'trash' ? (
                <button type="button" onClick={bulkDeleteForever} className="flex h-8 w-8 cursor-pointer items-center justify-center text-off hover:bg-line hover:text-brand" aria-label="Delete forever">
                  <Trash2 className="h-4 w-4" />
                </button>
              ) : (
                <button type="button" onClick={bulkTrash} className="flex h-8 w-8 cursor-pointer items-center justify-center text-off hover:bg-line hover:text-brand" aria-label="Move to trash">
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
              <span className="ml-auto text-xs text-off">{fmtDate(selected.updated_at || selected.created_at)}</span>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center text-off hover:bg-line hover:text-ink"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              <div className="flex items-start gap-3">
                <Avatar name={box === 'sent' ? selected.to_name || selected.to_email : selected.from_name || selected.from_email} />
                <div className="min-w-0 flex-1">
                  <h2 className="text-xl font-normal text-ink">{selected.subject || '(no subject)'}</h2>
                  <p className="mt-1 text-sm text-muted">
                    <span className="font-bold text-ink">{selected.from_name}</span>{' '}
                    <a className="text-navy hover:underline" href={`mailto:${selected.from_email}`}>
                      &lt;{selected.from_email}&gt;
                    </a>
                  </p>
                  <p className="text-sm text-muted">
                    to{' '}
                    <a className="text-navy hover:underline" href={`mailto:${selected.to_email}`}>
                      {selected.to_name || selected.to_email}
                    </a>
                  </p>
                </div>
              </div>
              <div className="mt-5 whitespace-pre-wrap text-[14.5px] leading-relaxed text-body">{selected.body}</div>
            </div>
            <div className="flex flex-wrap gap-2 border-t border-line bg-wash px-5 py-3">
              <Button variant="outline" icon={<Reply className="h-4 w-4" />} onClick={reply}>Reply</Button>
              <Button variant="outline" icon={<Undo2 className="h-4 w-4" />} onClick={() => setSelectedId(null)}>Close</Button>
            </div>
          </div>
        </div>
      )}

      {/* Compose pop-up — docks at the bottom-right like Gmail's own
          compose window, and can be minimised to a title bar while you
          keep browsing or reading other mail without losing the draft. */}
      {compose && (
        <div
          className={cn(
            composeMinimized
              ? 'fixed right-3 bottom-0 z-50 w-full max-w-[26rem] sm:right-6'
              : 'fixed inset-0 z-50 flex cursor-default items-center justify-center bg-ink/50 p-3 backdrop-blur-sm sm:p-6'
          )}
          onClick={composeMinimized ? undefined : () => setComposeMinimized(true)}
          role="dialog"
          aria-modal={!composeMinimized}
          aria-label="New message"
        >
          <div
            className={cn(
              'flex flex-col overflow-hidden bg-paper shadow-2xl',
              composeMinimized
                ? 'h-12 w-full rounded-t-xl ring-1 ring-black/10'
                : 'max-h-[92vh] w-[96vw] max-w-7xl rounded-xl'
            )}
            onClick={(e) => e.stopPropagation()}
          >
          <div
            className="flex shrink-0 cursor-pointer items-center justify-between bg-navy-deep px-4 py-2.5 text-white"
            onClick={() => setComposeMinimized((v) => !v)}
          >
            <h2 className="truncate text-sm font-bold">{subject.trim() || 'New Message'}</h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setComposeMinimized((v) => !v);
                }}
                className="flex h-7 w-7 cursor-pointer items-center justify-center text-white/80 hover:text-white"
                aria-label={composeMinimized ? 'Expand' : 'Minimise'}
              >
                {composeMinimized ? <Maximize2 className="h-3.5 w-3.5" /> : <Minus className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  discardDraft();
                }}
                className="flex h-7 w-7 cursor-pointer items-center justify-center text-white/80 hover:text-white"
                aria-label="Discard draft"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          {!composeMinimized && (
            <form onSubmit={send} className="flex min-h-0 flex-1 flex-col" noValidate>
              <div className="border-b border-line px-4">
                <Select
                  value={toEmail}
                  onChange={(e) => setToEmail(e.target.value)}
                  error={fields.to_email}
                  className="h-11 border-0 px-0 focus:ring-0"
                >
                  <option value="">Recipients</option>
                  {recipients.map(([email, label]) => (
                    <option key={email} value={email}>
                      {label} — {email}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="border-b border-line px-4">
                <input
                  type="email"
                  value={toEmail}
                  onChange={(e) => setToEmail(e.target.value)}
                  placeholder="To"
                  className="h-11 w-full border-0 bg-transparent px-0 text-[14.5px] text-ink outline-none placeholder:text-off"
                />
              </div>
              <div className="border-b border-line px-4">
                <input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Subject"
                  className="h-11 w-full border-0 bg-transparent px-0 text-[14.5px] font-bold text-ink outline-none placeholder:text-off placeholder:font-normal"
                />
                {fields.subject && <p className="pb-1.5 text-xs font-bold text-brand">{fields.subject}</p>}
              </div>
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Compose email"
                className="min-h-0 w-full flex-1 resize-none border-0 bg-transparent px-4 py-3 text-[14.5px] leading-relaxed text-ink outline-none placeholder:text-off"
              />
              {fields.body && <p className="px-4 pb-2 text-xs font-bold text-brand">{fields.body}</p>}
              <div className="flex shrink-0 items-center gap-2 border-t border-line bg-wash px-4 py-3">
                <Button type="submit" loading={busy} icon={<Send className="h-4 w-4" />}>
                  Send
                </Button>
                <button
                  type="button"
                  onClick={discardDraft}
                  className="ml-auto flex h-9 w-9 cursor-pointer items-center justify-center text-off hover:bg-line hover:text-brand"
                  aria-label="Discard draft"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </form>
          )}
          </div>
        </div>
      )}

      {toast && <Toast message={toast} />}
    </>
  );
}
