import { useEffect, useState } from 'react';
import { Mic, Plus, Trash2, Pencil } from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { api, errMsg } from '../lib/api';
import { useDebounced } from '../hooks/useLoad';
import { PageHeader, Card, Button, Input, TextArea, Spinner, ErrorBox, Toast, Empty, fmtDate, Pill } from '../components/ui';
import type { Interview, InterviewStatus } from '../lib/types';

const STATUS_LABEL: Record<InterviewStatus, string> = {
  draft: 'Draft',
  recorded: 'Recorded',
  transcribed: 'Transcribed',
  published: 'Published',
};

const STATUS_COLOR: Record<InterviewStatus, string> = {
  draft: 'bg-muted text-muted',
  recorded: 'bg-blue-100 text-blue-800',
  transcribed: 'bg-amber-100 text-amber-800',
  published: 'bg-green-100 text-green-800',
};

export default function InterviewsPage() {
  const [q, setQ] = useState('');
  const debouncedQ = useDebounced(q, 300);
  const list = useApi<{ interviews: Interview[] }>(() => api(`/api/interviews${debouncedQ ? `?q=${encodeURIComponent(debouncedQ)}` : ''}`), [debouncedQ]);
  const [openId, setOpenId] = useState<number | 'new' | null>(null);
  const [title, setTitle] = useState('');
  const [guest, setGuest] = useState('');
  const [summary, setSummary] = useState('');
  const [body, setBody] = useState('');
  const [status, setStatus] = useState<InterviewStatus>('draft');
  const [audioUrl, setAudioUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [delId, setDelId] = useState<number | null>(null);

  useEffect(() => {
    document.title = 'Interview Recorder · 180news Newsroom CMS';
  }, []);

  const interviews = list.data?.interviews || [];

  const openInterview = (i?: Interview) => {
    if (i) {
      setOpenId(i.id);
      setTitle(i.title);
      setGuest(i.guest);
      setSummary(i.summary);
      setBody(i.body);
      setStatus(i.status);
      setAudioUrl(i.audio_url || '');
    } else {
      setOpenId('new');
      setTitle('');
      setGuest('');
      setSummary('');
      setBody('');
      setStatus('draft');
      setAudioUrl('');
    }
  };

  const close = () => setOpenId(null);

  const save = async () => {
    setSaving(true);
    try {
      const payload = {
        title: title.trim() || 'Untitled interview',
        guest: guest.trim(),
        summary: summary.trim(),
        body,
        status,
        audio_url: audioUrl.trim() || null,
      };
      if (openId === 'new') {
        await api('/api/interviews', { method: 'POST', body: payload });
        setToast('Interview created.');
      } else if (openId) {
        await api('/api/interviews', { method: 'PUT', body: { id: openId, ...payload } });
        setToast('Interview saved.');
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

  const remove = async () => {
    if (!delId) return;
    try {
      await api('/api/interviews', { method: 'DELETE', body: { id: delId } });
      setToast('Interview deleted.');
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
        title="Interview Recorder"
        description="Record interviews, capture guest details and transcribe them into story clips."
        actions={
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => openInterview()}>
            New interview
          </Button>
        }
      />

      <div className="mb-4 max-w-sm">
        <Input placeholder="Search interviews…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div>
          {list.loading && !list.data ? (
            <Spinner label="Loading interviews" />
          ) : list.error ? (
            <ErrorBox message={list.error} onRetry={() => list.reload()} />
          ) : interviews.length === 0 ? (
            <Card>
              <Empty icon={<Mic className="h-8 w-8" />} title="No interviews yet">
                Record an interview and it will appear here with its guest details and transcript.
              </Empty>
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {interviews.map((i) => (
                <Card
                  key={i.id}
                  className={`cursor-pointer p-4 transition-colors hover:border-navy ${openId === i.id ? 'border-navy' : ''}`}
                >
                  <div onClick={() => openInterview(i)}>
                    <div className="mb-1 flex items-start justify-between gap-2">
                      <h3 className="min-w-0 flex-1 truncate font-extrabold text-ink">{i.title}</h3>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${STATUS_COLOR[i.status]}`}>
                        {STATUS_LABEL[i.status]}
                      </span>
                    </div>
                    {i.guest ? <p className="mb-1 text-sm text-muted">with {i.guest}</p> : null}
                    <p className="line-clamp-3 text-sm text-body whitespace-pre-wrap">{i.summary || i.body || 'No content yet.'}</p>
                    <p className="mt-2 text-xs text-muted">{i.author_name} · {fmtDate(i.updated_at)}</p>
                  </div>
                  <div className="mt-2 flex gap-3">
                    <button
                      type="button"
                      className="inline-flex cursor-pointer items-center gap-1 text-xs font-bold text-brand hover:underline"
                      onClick={(e) => { e.stopPropagation(); openInterview(i); }}
                    >
                      <Pencil className="h-3 w-3" /> Edit
                    </button>
                    <button
                      type="button"
                      className="inline-flex cursor-pointer items-center gap-1 text-xs font-bold text-brand hover:underline"
                      onClick={(e) => { e.stopPropagation(); setDelId(i.id); }}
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
            <h2 className="mb-3 text-lg font-extrabold">{openId === 'new' ? 'New interview' : 'Edit interview'}</h2>
            <div className="space-y-3">
              <Input label="Title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Interview title" />
              <Input label="Guest" value={guest} onChange={(e) => setGuest(e.target.value)} placeholder="Guest name" />
              <TextArea label="Summary" rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Short summary" className="resize-y" />
              <TextArea label="Transcript / Notes" rows={10} value={body} onChange={(e) => setBody(e.target.value)} className="resize-y" placeholder="Transcript or notes" />
              <Input label="Audio URL" value={audioUrl} onChange={(e) => setAudioUrl(e.target.value)} placeholder="https://…" />
              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-muted">Status</label>
                <select
                  className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-navy"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as InterviewStatus)}
                >
                  <option value="draft">Draft</option>
                  <option value="recorded">Recorded</option>
                  <option value="transcribed">Transcribed</option>
                  <option value="published">Published</option>
                </select>
              </div>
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
            <h3 className="text-lg font-extrabold">Delete this interview?</h3>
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
