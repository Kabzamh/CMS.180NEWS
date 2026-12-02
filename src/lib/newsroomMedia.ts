/**
 * Video and audio uploads go through the SECURITY DEFINER newsroom-media edge
 * function, which authorizes the signed-in session, stores the file in the
 * public `newsroom-media` Supabase Storage bucket, and registers it in the
 * `newsroom_media` table via the `newsroom_media_save` RPC.
 */
import { newsroomClient } from './newsroomReal';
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
  const data = await res.json();
  return {
    id: data.id,
    url: data.url,
    file_name: data.file_name,
    content_type: data.content_type,
    alt: data.alt || '',
    width: data.width ?? null,
    height: data.height ?? null,
    size: data.size ?? null,
    path: data.path || '',
    kind: data.kind || 'video',
    created_at: new Date().toISOString(),
  };
}
