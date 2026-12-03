import { useEffect, useState } from 'react';
import { newsroomClient } from './newsroomReal';
import type { MediaAsset } from './types';
import { uploadMedia } from './newsroomMedia';

// Image uploads go through the newsroom-media edge function, which stores the
// file in Supabase Storage and registers it in the newsroom_media table.
// This path works reliably and supports images, video, and audio.
export const imageUploadsEnabled = () => import.meta.env.VITE_NEWSROOM_SYNC_PREVIEW === 'true';
const imageEndpoint = 'https://javkaoplhtexqslyphqe.supabase.co/functions/v1/newsroom-image';
const imageIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function isPrivateHeroUrl(src: string): boolean {
  try {
    const u = new URL(src); const id = u.searchParams.get('id');
    return Boolean(id && imageIdPattern.test(id) && src === `${imageEndpoint}?id=${id}`);
  } catch { return false; }
}

async function sessionHeaders(): Promise<Record<string, string>> {
  const { data, error } = await newsroomClient().auth.getSession();
  if (error || !data.session?.access_token) throw new Error('Sign in again to use private images.');
  return { Authorization: `Bearer ${data.session.access_token}`, apikey: String(import.meta.env.VITE_SUPABASE_ANON_KEY || '') };
}

// Image uploads now use the newsroom-media edge function. The previous
// newsroom-image edge function (ImageMagick WASM) was failing to initialize,
// causing every upload to return "uncertain". This alias preserves the existing
// API surface so callers don't need to change.
export async function uploadPrivateHero(file: File): Promise<MediaAsset> {
  return uploadMedia(file);
}

// No-op recovery functions: the reservation-based recovery system is no longer
// used. Uploads go directly through newsroom-media and either succeed or throw.
export async function checkPrivateHero(id: string): Promise<{state:string;row?:MediaAsset}> {
  return { state: 'unknown' };
}

export async function pendingPrivateHeroes(): Promise<{id:string;started:number}[]> { return []; }
export async function acknowledgePrivateHero(id: string): Promise<void> { /* no-op */ }

// The stable URL is saved in stories. Authenticated bytes are converted to an
// ephemeral blob URL only for display; tokens and blob URLs are never persisted.
export function NewsroomImage({src, alt, className}: {src:string; alt:string; className?:string}) {
  const [display, setDisplay] = useState(src);
  useEffect(() => {
    let alive = true; let objectUrl: string | null = null; const abort = new AbortController();
    setDisplay(src);
    if (import.meta.env.VITE_NEWSROOM_SYNC_PREVIEW === 'true' && isPrivateHeroUrl(src)) {
      void (async () => {
        try {
          const headers = await sessionHeaders();
          const response = await fetch(`${src}&preview=1`, {headers, signal:abort.signal, cache:'no-store', redirect:'error'});
          if (!response.ok) return; // Public URL may still render a published asset.
          const mime = response.headers.get('content-type')?.split(';')[0];
          if (!mime || !['image/png','image/jpeg','image/webp'].includes(mime)) return;
          const blob = await response.blob();
          if (!blob.size || blob.size > 6 * 1024 * 1024 || !alive) return;
          objectUrl = URL.createObjectURL(blob);
          if (alive) setDisplay(objectUrl);
        } catch { /* A private image remains unavailable without a valid session. */ }
      })();
    }
    return () => { alive = false; abort.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [src]);
  return <img src={display} alt={alt} className={className} />;
}
