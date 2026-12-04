import { useEffect, useRef, useState } from 'react';
import { Upload, Trash2, Pencil, X, Film, Headphones } from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { api, errMsg } from '../lib/api';
import { NewsroomImage, imageUploadsEnabled, uploadPrivateHero, pendingPrivateHeroes, checkPrivateHero, acknowledgePrivateHero } from '../lib/newsroomImages';
import { PageHeader, Card, Button, Input, Spinner, ErrorBox, Toast, Empty } from '../components/ui';
import type { MediaAsset } from '../lib/types';

function fmtSize(bytes: number | null | undefined): string {
  if (bytes == null || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function MediaPage() {
  const list = useApi<MediaAsset[]>(() => api('/api/media'), []);
  const connected = import.meta.env.VITE_NEWSROOM_SYNC_PREVIEW === 'true';
  const [pendingUploads, setPendingUploads] = useState<{id:string;started:number}[]>([]);
  const [recoveryMessage, setRecoveryMessage] = useState('');
  const refreshUploads = async () => { try { setPendingUploads(await pendingPrivateHeroes()); } catch { setRecoveryMessage('Upload recovery is unavailable.'); } };
  useEffect(() => { if (connected && imageUploadsEnabled()) void refreshUploads(); }, [connected]);
  const checkUpload = async (id:string) => { try { const result=await checkPrivateHero(id);
    if (result.state==='registered' && result.row) { await list.reload(true); await acknowledgePrivateHero(id); await refreshUploads(); setRecoveryMessage('Recovered image is in the library.'); }
    else if(result.state==='pending') setRecoveryMessage('Upload is still pending. Check again before retrying.');
    else if(result.state==='expired') setRecoveryMessage('The reservation expired; the result may still be settling. Check again later.');
    else setRecoveryMessage('The outcome is unknown. Check again later before retrying.');
  } catch { setRecoveryMessage('Could not check upload status. Try again later.'); } };
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [edit, setEdit] = useState<MediaAsset | null>(null);
  const [alt, setAlt] = useState('');
  const [preview, setPreview] = useState<MediaAsset | null>(null);
  const [delTarget, setDelTarget] = useState<MediaAsset | null>(null);
  const [filter, setFilter] = useState<'all' | 'image' | 'video' | 'audio'>('all');

  useEffect(() => {
    document.title = 'Media library · 180news Newsroom CMS';
  }, []);

  const upload = async (file: File) => {
    setUploading(true);
    try {
      if (connected) {
        await uploadPrivateHero(file);
      } else {
      const base64 = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result).split(',')[1]);
        r.onerror = reject;
        r.readAsDataURL(file);
      });
      await api('/api/media', {
        method: 'POST',
        body: { fileName: file.name, fileBase64: base64, contentType: file.type },
      });
      }
      setToast('Uploaded.');
      await list.reload(true);
    } catch (e) {
      setToast(errMsg(e));
    } finally {
      if (connected && imageUploadsEnabled()) await refreshUploads();
      setUploading(false);
      setTimeout(() => setToast(null), 5000);
    }
  };

  const saveAlt = async () => {
    if (!edit) return;
    try {
      await api('/api/media', { method: 'PUT', body: { id: edit.id, alt } });
      setToast('Description saved.');
      setEdit(null);
      await list.reload(true);
    } catch (e) {
      setToast(errMsg(e));
    } finally {
      setTimeout(() => setToast(null), 3000);
    }
  };

  const confirmDelete = async () => {
    if (!delTarget) return;
    try {
      await api('/api/media', { method: 'DELETE', body: { id: delTarget.id } });
      setToast('Removed from the library.');
      await list.reload(true);
      if (preview?.id === delTarget.id) setPreview(null);
    } catch (e) {
      setToast(errMsg(e));
    } finally {
      setDelTarget(null);
      setTimeout(() => setToast(null), 3000);
    }
  };

  const items = (list.data || []).filter((m) => filter === 'all' || m.kind === filter || m.content_type?.startsWith(filter + '/'));

  return (
    <>
      <PageHeader
        eyebrow="Desk"
        title="Media library"
        description="Pictures, short videos and audio clips for stories and adverts."
        actions={
          <>
            <input ref={fileRef} type="file" accept={connected ? "image/png,image/jpeg,image/webp" : "image/*,video/*,audio/*"} className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
            <Button loading={uploading} disabled={connected && !imageUploadsEnabled()} icon={<Upload className="h-4 w-4" />} onClick={() => fileRef.current?.click()}>
              Upload
            </Button>
          </>
        }
      />
      {connected && imageUploadsEnabled() && <p className="mb-3 text-sm text-muted">Uploads are PNG, JPEG or WebP up to 6 MB, for story hero images. They remain private until used by a published story; adverts need separate public creative.</p>}
      {connected && imageUploadsEnabled() && pendingUploads.length > 0 && <div className="mb-4 space-y-2 border border-line-strong p-3 text-sm"><p>Uncertain uploads: check the result before retrying.</p>{pendingUploads.map(u => <div key={u.id} className="flex items-center gap-2"><span className="break-all">{u.id}</span><button type="button" className="underline" onClick={() => void checkUpload(u.id)}>Check upload</button><button type="button" className="underline" onClick={() => { if (window.confirm('Forget this recovery ID? This does not cancel or delete the upload and may make its result harder to find.')) void acknowledgePrivateHero(u.id).then(refreshUploads).catch(() => setRecoveryMessage('Could not forget upload.')); }}>Forget</button></div>)}</div>}
      {recoveryMessage && <p role="status" className="mb-3 text-sm text-muted">{recoveryMessage}</p>}
      <div className="mb-4 flex gap-2">
        {(['all', 'image', 'video', 'audio'] as const).map((f) => (
          <Button key={f} size="sm" variant={filter === f ? 'navy' : 'outline'} onClick={() => setFilter(f)} className="capitalize">
            {f}
          </Button>
        ))}
      </div>
      <Card>
        {list.loading ? <Spinner /> : list.error ? <ErrorBox message={list.error} onRetry={() => list.reload()} /> : !items.length ? (
          <Empty title="Nothing in the library yet" />
        ) : (
          <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 md:grid-cols-4">
            {items.map((m) => (
              <div key={m.id} className="group border border-line bg-wash transition-colors hover:border-navy">
                <button
                  type="button"
                  className="block w-full cursor-pointer text-left"
                  onClick={() => setPreview(m)}
                  aria-label={`Preview ${m.file_name}`}
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-ink">
                  {m.kind === 'image' || m.content_type?.startsWith('image/') ? (
                    <NewsroomImage src={m.url} alt={m.alt || ''} className="h-full w-full object-cover" />
                  ) : m.kind === 'video' || m.content_type?.startsWith('video/') ? (
                    m.thumbnail ? (
                      <img src={m.thumbnail} alt={m.file_name || ''} className="h-full w-full object-cover" />
                    ) : (
                      <video src={m.url} className="h-full w-full object-cover" muted />
                    )
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-navy-tint text-sm font-bold text-navy">Audio</div>
                  )}
                  <span className="absolute left-1.5 top-1.5 rounded bg-ink/75 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                    {m.kind === 'image' ? 'Image' : m.kind === 'video' ? 'Video' : m.kind === 'audio' ? 'Audio' : m.kind}
                  </span>
                  <div className="absolute right-1.5 top-1.5 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      className="cursor-pointer rounded bg-ink/75 p-1.5 text-white hover:bg-ink"
                      aria-label="Edit description"
                      onClick={(e) => { e.stopPropagation(); setEdit(m); setAlt(m.alt || ''); }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      className="cursor-pointer rounded bg-ink/75 p-1.5 text-white hover:bg-brand"
                      aria-label="Delete"
                      onClick={(e) => { e.stopPropagation(); setDelTarget(m); }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                </button>
                <div className="space-y-1 p-2">
                  <p className="truncate text-xs font-bold text-ink">{m.file_name}</p>
                  <p className="text-[11px] text-muted">
                    {fmtSize(m.size)}{m.width && m.height ? ` · ${m.width}×${m.height}` : ''}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {edit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-deep/70 p-4">
          <div className="w-full max-w-md space-y-4 border border-line bg-paper p-6">
            <h3 className="text-lg font-extrabold">Description</h3>
            <Input label="Alt text" value={alt} onChange={(e) => setAlt(e.target.value)} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEdit(null)}>Cancel</Button>
              <Button onClick={saveAlt}>Save</Button>
            </div>
          </div>
        </div>
      )}
      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-deep/80 p-4" onClick={() => setPreview(null)}>
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden border border-line bg-paper" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 border-b border-line px-5 py-3">
              <h3 className="min-w-0 flex-1 truncate text-base font-extrabold text-ink">{preview.file_name}</h3>
              <button
                type="button"
                className="cursor-pointer rounded p-1.5 text-muted hover:bg-wash hover:text-ink"
                onClick={() => setPreview(null)}
                aria-label="Close preview"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-ink p-4">
              {(preview.kind === 'image' || preview.content_type?.startsWith('image/')) ? (
                <img src={preview.url} alt={preview.alt || ''} className="max-h-full max-w-full object-contain" />
              ) : (preview.kind === 'video' || preview.content_type?.startsWith('video/')) ? (
                <video src={preview.url} controls autoPlay playsInline className="max-h-full max-w-full object-contain" />
              ) : (
                <div className="flex w-full max-w-xl flex-col items-center gap-4 bg-paper p-8">
                  <Headphones className="h-12 w-12 text-navy" />
                  <audio src={preview.url} controls autoPlay className="w-full" />
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                <span className="flex items-center gap-1 capitalize">
                  {preview.kind === 'image' ? <Film className="h-3.5 w-3.5" /> : <Headphones className="h-3.5 w-3.5" />}
                  {preview.kind}
                </span>
                {fmtSize(preview.size) && <span>{fmtSize(preview.size)}</span>}
                {preview.width && preview.height && <span>{preview.width}×{preview.height}</span>}
                {preview.alt && <span className="max-w-[300px] truncate">“{preview.alt}”</span>}
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => { setEdit(preview); setAlt(preview.alt || ''); }}>
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </Button>
                <Button size="sm" variant="danger" onClick={() => setDelTarget(preview)}>
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
      {delTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-deep/70 p-4">
          <div className="w-full max-w-md border border-line bg-paper p-6">
            <h3 className="text-lg font-extrabold">Delete this media?</h3>
            <p className="mt-2 text-sm text-muted">“{delTarget.file_name}” will be permanently removed from the library. This cannot be undone.</p>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDelTarget(null)}>Cancel</Button>
              <Button variant="danger" onClick={confirmDelete}>Delete</Button>
            </div>
          </div>
        </div>
      )}
      {toast && <Toast message={toast} />}
    </>
  );
}
