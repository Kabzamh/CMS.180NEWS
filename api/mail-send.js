/**
 * Outbound mail delivery. The desk's Send button saves the message first
 * (newsroom_mail_save — the Sent folder), then calls this endpoint to put
 * the same message on the wire over SMTP (smtp.180news.co.za:465).
 *
 * Auth: the caller's Supabase session token is verified against /auth/v1/user
 * and then used to call newsroom_mail_send_config, which only answers for
 * signed-in staff and never exposes mailbox passwords to the browser.
 */
import nodemailer from 'nodemailer';

const SUPABASE_URL = (process.env.SUPABASE_URL || 'https://javkaoplhtexqslyphqe.supabase.co').replace(/\/+$/, '');
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const PUBLIC_KEY =
  process.env.SUPABASE_PUBLIC_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imphdmthb3BsaHRleHFzbHlwaHFlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAxNTYwNTIsImV4cCI6MjEwNTczMjA1Mn0.hQohGkYy6f6UcYd8oNuaU29iRfxljrF0zDG5xqJSXEM';

const CORS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: CORS });
}

async function verifyUser(token) {
  try {
    const resp = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey: SERVICE_ROLE_KEY || PUBLIC_KEY },
    });
    if (!resp.ok) return null;
    const user = await resp.json().catch(() => null);
    return user && user.id ? user : null;
  } catch {
    return null;
  }
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  try {
    const auth = req.headers.get('Authorization') || '';
    const token = auth.replace(/^Bearer\s+/i, '').trim();
    if (!token) return json({ error: 'Not signed in.' }, 401);
    const user = await verifyUser(token);
    if (!user) return json({ error: 'Not signed in.' }, 401);

    const body = (await req.json().catch(() => null)) || {};
    const to = String(body.to || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const cc = String(body.cc || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const subject = String(body.subject || '').slice(0, 990);
    const text = String(body.body || '').slice(0, 100_000);
    if (!to.length) return json({ error: 'No recipient.' }, 400);
    for (const addr of [...to, ...cc]) {
      if (!EMAIL_RE.test(addr)) return json({ error: `Invalid address: ${addr}` }, 400);
    }

    // The sending mailbox: staff-only RPC, called with the caller's own token.
    const cfgResp = await fetch(`${SUPABASE_URL}/rest/v1/rpc/newsroom_mail_send_config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SERVICE_ROLE_KEY || PUBLIC_KEY, Authorization: `Bearer ${token}` },
      body: '{}',
    });
    const cfg = await cfgResp.json().catch(() => null);
    if (!cfgResp.ok || !cfg || !cfg.password) {
      const msg = (cfg && (cfg.message || cfg.error)) || 'The sending mailbox is not configured.';
      return json({ error: msg }, 502);
    }

    const transport = nodemailer.createTransport({
      host: cfg.host || 'smtp.180news.co.za',
      port: Number(cfg.port) || 465,
      secure: true,
      auth: { user: cfg.email, pass: cfg.password },
      connectionTimeout: 15_000,
      greetingTimeout: 10_000,
      socketTimeout: 30_000,
    });
    const senderName = String(cfg.sender_name || '180news Newsroom').replace(/["\\]/g, '');
    const info = await transport.sendMail({
      from: `"${senderName}" <${cfg.email}>`,
      replyTo: cfg.sender_email && EMAIL_RE.test(cfg.sender_email) ? cfg.sender_email : undefined,
      to: to.join(', '),
      cc: cc.length ? cc.join(', ') : undefined,
      subject: subject || '(no subject)',
      text,
    });
    return json({ ok: true, id: info.messageId || null });
  } catch (e) {
    return json({ error: (e && e.message) || String(e) }, 500);
  }
}
