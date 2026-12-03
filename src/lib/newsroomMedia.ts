/**
 * Video and audio uploads go through the SECURITY DEFINER newsroom-media edge
 * function, which authorizes the signed-in session, stores the file in the
 * public `newsroom-media` Supabase Storage bucket, and registers it in the
 * `newsroom_media` table via the `newsroom_media_save` RPC.
 */
import { newsroomClient } from './newsroomReal';
import { generateVideoThumb } from './videoThumb';
import type { MediaAsset } from './types';

const mediaEndpoint = 'https://javkaoplhtexqslyphqe.supabase.co/functions/v1/newsroom-media';

export const mediaUploadsEnabled = () => import.meta.env.VITE_NEWSROOM_SYNC_PREVIEW === 'true';

async function sessionHeaders(): Promise<Record<string, string>> {
  const { data, error } = await newsroomClient().auth.getSession();
  if (error || !data.session?.access_token) throw new Error('Sign in again to upload media.');
  return { Authorization: `Bearer ${data.session.access_token}`, apikey: String(import.meta.env.VITE_SUPABASE_ANON_KEY || '') };
}

/**
 * Upload a video or audio file to the newsroom-media edge function.
 * Returns the registered media asset with its public storage URL.
 */
export async function uploadMedia(file: File): Promise<MediaAsset> {
  if (!mediaUploadsEnabled()) throw new Error('Media uploads are not enabled.');
  const headers = await sessionHeaders();
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch(mediaEndpoint, {
    method: 'POST',
    headers,
    body: formData,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Upload failed (${res.status})`);
  }
  const result = await res.json();
  // The edge function returns the RPC response: { id, data: {url, file_name, ...}, revision }
  const row = (result.data || result) as Record<string, unknown>;
  const asset: MediaAsset = {
    id: result.id ?? (row.id as number) ?? 0,
    url: String(row.url || ''),
    file_name: String(row.file_name || ''),
    content_type: String(row.content_type || ''),
    alt: String(row.alt || ''),
    width: (row.width as number) ?? null,
    height: (row.height as number) ?? null,
    size: (row.size as number) ?? null,
    path: String(row.path || ''),
    kind: String(row.kind || 'video'),
    thumbnail: null,
    created_at: new Date().toISOString(),
  };
  if (asset.kind === 'video' || asset.content_type.startsWith('video/')) {
    const thumbBlob = await generateVideoThumb(file);
    if (thumbBlob) {
      try {
        const thumbFile = new File([thumbBlob], `${asset.file_name}.jpg`, { type: 'image/jpeg' });
        const thumbFormData = new FormData();
        thumbFormData.append('file', thumbFile);
        const thumbRes = await fetch(mediaEndpoint, { method: 'POST', headers, body: thumbFormData });
        if (thumbRes.ok) {
          const thumbResult = await thumbRes.json();
          const thumbRow = (thumbResult.data || thumbResult) as Record<string, unknown>;
          asset.thumbnail = String(thumbRow.url || '') || null;
        }
      } catch {
        asset.thumbnail = null;
      }
    }
  }
  return asset;
}
