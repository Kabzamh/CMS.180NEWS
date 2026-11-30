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

// Real newsroom only: never fall back to browser-local sample data.
// Writes are always permitted at this layer: every write path is a SECURITY
// DEFINER RPC that enforces the newsroom role model (owner / editor / writer),
// so the RPC — not the client — is the permission boundary.
export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  if (import.meta.env.VITE_NEWSROOM_SYNC_PREVIEW !== 'true') {
    throw new ApiError('Newsroom connection is not configured. No data was changed.', 503);
  }
  const result = await newsroomReadPreview(opts.method ?? 'GET', path, opts.body);
  if (result.status < 200 || result.status >= 300) {
    const body = (result.body ?? {}) as { error?: string };
    throw new ApiError(body.error || 'Newsroom request failed', result.status);
  }
  return result.body as T;
}

export function errMsg(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return 'Something went wrong.';
}

export const errorMessage = errMsg;
