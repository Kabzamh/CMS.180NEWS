/**
 * Mail sync proxy: forwards the browser's sync request to the Supabase
 * mail-sync edge function server-side via HTTP fetch, bypassing CORS.
 * The edge function does the IMAP sync via Deno TCP sockets.
 *
 * Classic Vercel Node (req, res) handler — the Web Request/Response style
 * accepted by this project's runtime never returns a response, so every
 * call hung; this form responds reliably.
 */
const SUPABASE_URL = (process.env.SUPABASE_URL || 'https://javkaoplhtexqslyphqe.supabase.co').replace(/\/+$/, '');
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
/** Public credential by design (same key the desk's browser code uses). */
const PUBLIC_KEY =
  process.env.SUPABASE_PUBLIC_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imphdmthb3BsaHRleHFzbHlwaHFlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAxNTYwNTIsImV4cCI6MjEwNTczMjA1Mn0.hQohGkYy6f6UcYd8oNuaU29iRfxljrF0zDG5xqJSXEM';

function cors(res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
}

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  try {
    const auth = req.headers.authorization || '';
    const token = auth.replace('Bearer ', '').trim();
    // Staff-only: the edge function validates this session token. Never fall
    // back to the service-role key for an unauthenticated caller — that would
    // let anyone on the internet trigger an IMAP sync.
    if (!token) {
      res.status(401).json({ ok: false, error: 'Sign in required.' });
      return;
    }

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
    res.status(resp.status).json(data);
  } catch (e) {
    res.status(500).json({ ok: false, error: (e && e.message) || String(e) });
  }
}
