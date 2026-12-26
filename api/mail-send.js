/**
 * Outbound mail delivery. The desk's Send button saves the message first
 * (newsroom_mail_save — the Sent folder), then calls this endpoint to put
 * the same message on the wire over SMTP (smtp.180news.co.za:465).
 *
 * Auth: the caller's Supabase session token is verified against /auth/v1/user
 * and then used to call newsroom_mail_send_config, which only answers for
 * signed-in staff and never exposes mailbox passwords to the browser.
 *
 * Classic Vercel Node (req, res) handler — the Web Request/Response style
 * accepted by this project's runtime never returns a response, so every
 * call hung; this form responds reliably.
 */
import nodemailer from 'nodemailer';
import { promises as dns } from 'node:dns';

const SUPABASE_URL = (process.env.SUPABASE_URL || 'https://javkaoplhtexqslyphqe.supabase.co').replace(/\/+$/, '');
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const PUBLIC_KEY =
  process.env.SUPABASE_PUBLIC_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imphdmthb3BsaHRleHFzbHlwaHFlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAxNTYwNTIsImV4cCI6MjEwNTczMjA1Mn0.hQohGkYy6f6UcYd8oNuaU29iRfxljrF0zDG5xqJSXEM';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cors(res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
}

/** The provider's SMTP endpoint presents its own certificate
 * (s59.registerdomain.net.za), not one for smtp.180news.co.za — dial the
 * canonical name behind the A record so certificate verification passes
 * without weakening TLS. Falls back to the configured host. */
async function tlsDialName(host) {
  try {
    const addrs = await dns.resolve4(host);
    const [ptr] = await dns.reverse(addrs[0]);
    if (ptr) {
      const name = ptr.replace(/\.$/, '');
      const fwd = await dns.lookup(name);
      if (fwd && fwd.address) return name;
    }
  } catch {
    /* no reverse record — dial the configured host as-is */
  }
  return host;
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

/** Branded signature appended to every mail the desk sends (HTML + text). */
function escapeHtml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Make bare URLs clickable in the HTML part (compose is plain text). */
function linkify(escaped) {
  return escaped.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#0f6fa8;">$1</a>');
}

function signatureHtml(senderName) {
  const name = escapeHtml(senderName || '180news Newsroom');
  return [
    '<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:26px;border-collapse:collapse;max-width:560px;font-family:Arial,Helvetica,sans-serif;">',
    '  <tr>',
    '    <td valign="top" style="border-top:3px solid #890303;padding:12px 14px 0 0;">',
    '      <img src="https://www.180news.co.za/logo.png" alt="180news" width="104" style="display:block;width:104px;height:auto;border:0;" />',
    '    </td>',
    '    <td valign="middle" style="border-top:3px solid #890303;padding-top:12px;font-size:13px;line-height:1.5;color:#0f172a;">',
    `      <p style="margin:0;font-size:14px;font-weight:800;color:#02034f;">${name}</p>`,
    '      <p style="margin:1px 0 0;font-size:12px;color:#64748b;">180news &middot; Live South African news headlines</p>',
    '      <p style="margin:6px 0 0;font-size:12px;">',
    '        <a href="https://www.180news.co.za" style="color:#02034f;font-weight:700;text-decoration:none;">www.180news.co.za</a>',
    '        <span style="color:#94a3b8;">&nbsp;&middot;&nbsp;</span>',
    '        <a href="https://www.180news.co.za/subscribe" style="color:#890303;font-weight:700;text-decoration:none;">Get the daily briefing &rarr;</a>',
    '      </p>',
    '    </td>',
    '  </tr>',
    '</table>',
  ].join('\n');
}

function signatureText(senderName) {
  return [
    '-- ',
    senderName || '180news Newsroom',
    '180news \u00b7 Live South African news headlines',
    'www.180news.co.za \u00b7 Get the daily briefing: https://www.180news.co.za/subscribe',
  ].join('\n');
}

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  try {
    const auth = req.headers.authorization || '';
    const token = auth.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      res.status(401).json({ error: 'Not signed in.' });
      return;
    }
    const user = await verifyUser(token);
    if (!user) {
      res.status(401).json({ error: 'Not signed in.' });
      return;
    }

    const raw = req.body;
    const body = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw || {};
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
    if (!to.length) {
      res.status(400).json({ error: 'No recipient.' });
      return;
    }
    for (const addr of [...to, ...cc]) {
      if (!EMAIL_RE.test(addr)) {
        res.status(400).json({ error: `Invalid address: ${addr}` });
        return;
      }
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
      res.status(502).json({ error: msg });
      return;
    }

    const transport = nodemailer.createTransport({
      host: await tlsDialName(cfg.host || 'smtp.180news.co.za'),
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
      text: `${text}\n${signatureText(senderName)}`,
      // The composed body plus the branded signature block. Clients that
      // prefer the plain-text part still get the text signature above.
      html: `${linkify(escapeHtml(text)).replace(/\r?\n/g, '<br/>')}${signatureHtml(senderName)}`,
    });
    res.status(200).json({ ok: true, id: info.messageId || null });
  } catch (e) {
    res.status(500).json({ error: (e && e.message) || String(e) });
  }
}
