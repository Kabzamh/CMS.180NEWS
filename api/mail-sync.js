/**
 * Mail sync proxy: forwards the browser's sync request to the Supabase
 * mail-sync edge function server-side via HTTP fetch, bypassing CORS.
 * The edge function does the IMAP sync via Deno TCP sockets.
 *
 * Restored from git history (deleted 2026-12-12) with two resilience
 * fallbacks: a built-in project URL and the public anon key, so the proxy
 * still forwards a signed-in staff token even when no Vercel env is set.
 */
const SUPABASE_URL = (process.env.SUPABASE_URL || 'https://javkaoplhtexqslyphqe.supabase.co').replace(/\/+$/, '');
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
/** Public credential by design (same key the desk's browser code uses). */
const PUBLIC_KEY =
  process.env.SUPABASE_PUBLIC_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imphdmthb3BsaHRleHFzbHlwaHFlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAxNTYwNTIsImV4cCI6MjEwNTczMjA1Mn0.hQohGkYy6f6UcYd8oNuaU29iRfxljrF0zDG5xqJSXEM';

const CORS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
};

export default async function handler(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

  try {
    const auth = req.headers.get('Authorization');
    const token = auth ? auth.replace('Bearer ', '') : '';

    const resp = await fetch(`${SUPABASE_URL}/functions/v1/mail-sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token || SERVICE_ROLE_KEY || PUBLIC_KEY}`,
        apikey: SERVICE_ROLE_KEY || PUBLIC_KEY,
      },
      body: JSON.stringify({}),
    });

    const data = await resp.json().catch(() => ({}));
    return new Response(JSON.stringify(data), {
      status: resp.status,
      headers: CORS,
    });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: e.message || String(e) }), {
      status: 500,
      headers: CORS,
    });
  }
}
