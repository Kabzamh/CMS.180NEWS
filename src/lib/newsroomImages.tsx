import { useEffect, useState } from 'react';
import { newsroomClient } from './newsroomReal';
import type { MediaAsset } from './types';
import { createUploadClient } from './upload-client-id.mjs';

// Image uploads go through the SECURITY DEFINER newsroom-image edge function,
// which authorizes the signed-in session. No separate env flag is required.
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

// Only the verified server session authorizes the upload. Its user ID merely
// namespaces local recovery IDs; it is never passed as server authorization.
export async function recoveryClient() {
  if (!imageUploadsEnabled()) throw new Error('Image uploads are not enabled.');
  const { data, error } = await newsroomClient().auth.getSession();
  if (error || !data.session?.user?.id) throw new Error('Sign in again to use private images.');
  return createUploadClient({endpoint:imageEndpoint, userId:data.session.user.id, storage:localStorage, headers:sessionHeaders});
}

function toMedia(result: {id:number;url:string;file_name:string;content_type:string;size:number;width?:number|null;height?:number|null}): MediaAsset {
 return { id:result.id,url:result.url,file_name:result.file_name,content_type:result.content_type,alt:'',width:result.width ?? null,height:result.height ?? null,size:result.size,path:'',kind:'image',thumbnail:null,created_at:new Date().toISOString() };
}

export async function uploadPrivateHero(file: File): Promise<MediaAsset> {
  const client=await recoveryClient(); const outcome=await client.upload(file);
  if(outcome.state!=='registered' || !outcome.result) throw new Error('Upload outcome is uncertain. Use Check upload below before retrying.');
  const row=toMedia(outcome.result);client.acknowledge(outcome.id);return row;
}

export async function checkPrivateHero(id: string): Promise<{state:string;row?:MediaAsset}> {
  const client=await recoveryClient();const outcome=await client.status(id);
  return outcome.state==='registered' && outcome.result ? {state:'registered',row:toMedia(outcome.result)} : {state:outcome.state};
}

export async function pendingPrivateHeroes(): Promise<{id:string;started:number}[]> { return (await recoveryClient()).pending(); }
export async function acknowledgePrivateHero(id: string): Promise<void> { (await recoveryClient()).acknowledge(id); }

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
