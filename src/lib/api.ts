import supabase from './supabase';
import { mockRequest } from './mockApi';
import { newsroomReadPreview } from './newsroomReadPreview';

export class ApiError extends Error {
  status: number;
  code: string | null;
  fields: Record<string, string> | null;
  constructor(message: string, status = 500, code: string | null = null, fields: Record<string, string> | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

// Routes whose data the public news app (/site) reads. Any successful
// mutation against one of these fires a `site-changed` window event so the
// CMS's live preview — and any other open tab showing /site — can sync
// immediately, instead of waiting for a route change or manual refresh.
const SITE_SYNCED_PATHS = new Set([
  '/api/articles',
  '/api/sections',
  '/api/tags',
  '/api/settings',
  '/api/ads',
  '/api/media',
  '/api/comments',
]);

function notifySiteChangedIfNeeded(path: string, method: string) {
  if (method === 'GET') return;
  let pathname = path;
  let search = '';
  try {
    const url = new URL(path, 'https://local.invalid');
    pathname = url.pathname;
    search = url.search;
  } catch {
    /* relative path without a parseable query — use as-is */
  }
  const isAuthorsUpdate = pathname === '/api/team' && /resource=authors/.test(search);
  if (SITE_SYNCED_PATHS.has(pathname) || isAuthorsUpdate) {
    window.dispatchEvent(new Event('site-changed'));
  }
}

// Two backends behind one call:
//
// - Signed in to the shared newsroom (Supabase): every route is resolved by
//   newsroomReadPreview against the newsroom RPCs, so what happens on this
//   desk is what the news app and every other device see. The RPCs enforce
//   the newsroom role model (owner / editor / writer), so they — not this
//   client — are the permission boundary.
// - Otherwise: the browser-local demo store in mockApi.ts, which mirrors the
//   same routes against localStore.ts, so the desk still works offline and
//   on accounts that only exist in this browser.
export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opts.method ?? 'GET';

  let token: string | null = null;
  try {
    const { data } = await supabase.auth.getSession();
    token = data.session?.access_token ?? null;
  } catch {
    token = null;
  }
  const liveNewsroom = !!token && !token.startsWith('demo-token-');

  let result: { status: number; body: unknown };
  if (liveNewsroom) {
    try {
      result = await newsroomReadPreview(method, path, opts.body);
    } catch (e) {
      throw new ApiError(e instanceof Error ? e.message : 'The newsroom could not be reached.', 503);
    }
  } else {
    await new Promise((resolve) => setTimeout(resolve, 90));
    try {
      result = await mockRequest(method, path, opts.body, token);
    } catch (e) {
      throw new ApiError(e instanceof Error ? e.message : 'Something went wrong.', 500);
    }
  }

  if (result.status < 200 || result.status >= 300) {
    const g = (result.body ?? {}) as { error?: string; code?: string; fields?: Record<string, string> };
    throw new ApiError(g.error || 'Request failed', result.status, g.code ?? null, g.fields ?? null);
  }
  notifySiteChangedIfNeeded(path, method);
  return result.body as T;
}

export function errMsg(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return 'Something went wrong.';
}

export const errorMessage = errMsg;
