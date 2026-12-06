/**
 * Mail sync: full IMAP sync done directly from Vercel (Node.js ES module).
 * Fetches unseen emails from imap.180news.co.za and stores them
 * in Supabase. Bypasses Supabase edge functions entirely to avoid
 * CORS and cross-region latency issues.
 */
import tls from 'tls';

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';

const HOST = 'imap.180news.co.za';
const PORT = 993;
const CONNECT_TIMEOUT_MS = 20000;
const MAX_MESSAGES = 20;

const CORS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
};

function extractEmail(h) {
  const m = h.match(/<([^>]+)>/);
  return m ? m[1] : h.trim();
}
function extractName(h) {
  const m = h.match(/^"?([^"<]*?)"?\s*</);
  return m ? m[1].trim() : '';
}
function decodeMime(s) {
  return s.replace(/=\?[^?]+\?([BQ])\?([^?]*)\?=([^=]*)\?=/g, (_, e, _d, t) => {
    try { return e === 'B' ? Buffer.from(t, 'base64').toString('utf-8') : decodeURIComponent(t.replace(/_/g, ' ')); } catch { return t; }
  }).replace(/=\?[^?]+\?[BQ]\?[^?]*\?=/g, '');
}
function decodeQP(s) {
  return s.replace(/=([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/=\r\n/g, '').replace(/=20/g, ' ');
}

function parseMsg(raw, uid) {
  try {
    const bodyStartMatch = raw.match(/\{(\d+)\}\r\n/);
    if (!bodyStartMatch) return { subject: '(parse error: no body)', from_email: '', from_name: '', to_email: '', to_name: '', cc_email: null, body: '', uid };
    const bodyStart = bodyStartMatch.index + bodyStartMatch[0].length;
    const bodyLen = parseInt(bodyStartMatch[1], 10);
    const rawMsg = raw.substring(bodyStart, bodyStart + bodyLen);
    const he = rawMsg.indexOf('\r\n\r\n');
    const hs = rawMsg.substring(0, he >= 0 ? he : rawMsg.length);
    const bs = rawMsg.substring(he >= 0 ? he + 4 : rawMsg.length);
    const headers = {};
    hs.split('\r\n').forEach(l => {
      const i = l.indexOf(':');
      if (i > 0) {
        const k = l.substring(0, i).trim().toLowerCase();
        if (!headers[k]) headers[k] = l.substring(i + 1).trim();
      }
    });
    const ct = headers['content-type'] || '';
    const cte = (headers['content-transfer-encoding'] || '').toLowerCase();
    let body = bs;
    if (cte === 'quoted-printable') body = decodeQP(body);
    if (ct.includes('text/html')) body = body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    return {
      subject: decodeMime(headers['subject'] || '(no subject)'),
      from_email: extractEmail(headers['from'] || ''),
      from_name: decodeMime(extractName(headers['from'] || '')),
      to_email: extractEmail(headers['to'] || ''),
      to_name: decodeMime(extractName(headers['to'] || '')),
      cc_email: headers['cc'] ? extractEmail(headers['cc']) : null,
      body: body.substring(0, 50000),
      uid
    };
  } catch (e) {
    return { subject: '(parse error: ' + e.message + ')', from_email: '', from_name: '', to_email: '', to_name: '', cc_email: null, body: '', uid };
  }
}

function imapFetch(user, pass, steps) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host: HOST, port: PORT, servername: HOST }, () => {
      steps.push('TLS connected to ' + HOST + ':' + PORT);
    });
    socket.setTimeout(CONNECT_TIMEOUT_MS);
    socket.setNoDelay(true);

    let settled = false;
    let tagN = 0;
    const queue = [];
    let processing = false;

    function fail(msg) {
      if (!settled) {
        settled = true;
        socket.destroy();
        reject(new Error(msg));
      }
    }

    socket.on('error', (e) => fail('Socket error: ' + e.message));
    socket.on('timeout', () => fail('Socket timeout'));

    function send(cmd) {
      return new Promise((resolve, reject) => {
        const tag = 'a' + (++tagN);
        queue.push({ tag, cmd, resolve, reject });
        if (!processing) processQueue();
      });
    }

    function processQueue() {
      if (settled || queue.length === 0) return;
      processing = true;
      const item = queue.shift();
      const respBuf = { data: '' };
      const onData = (chunk) => {
        respBuf.data += chunk.toString('utf-8');
        const lines = respBuf.data.split('\r\n');
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          if (line.startsWith(item.tag + ' OK') || line.startsWith(item.tag + ' BAD') || line.startsWith(item.tag + ' NO')) {
            socket.removeListener('data', onData);
            processing = false;
            if (line.startsWith(item.tag + ' OK')) {
              item.resolve(respBuf.data);
            } else {
              item.reject(new Error(item.tag + ' failed: ' + line));
            }
            if (queue.length > 0) processQueue();
            return;
          }
        }
      };
      socket.on('data', onData);
      socket.write(item.tag + ' ' + item.cmd + '\r\n');
    }

    const waitGreeting = () => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Greeting timeout after ' + CONNECT_TIMEOUT_MS + 'ms')), CONNECT_TIMEOUT_MS);
      const onData = (chunk) => {
        if (chunk.toString('utf-8').includes('\r\n')) {
          clearTimeout(timer);
          socket.removeListener('data', onData);
          resolve();
        }
      };
      socket.on('data', onData);
    });

    waitGreeting().then(async () => {
      steps.push('Received IMAP greeting');
      const loginResp = await send('LOGIN "' + user + '" "' + pass + '"');
      steps.push('LOGIN response: ' + loginResp.substring(0, 200));
      if (!loginResp.includes(' OK')) throw new Error('LOGIN failed');
      steps.push('LOGIN OK');

      const selResp = await send('SELECT INBOX');
      steps.push('SELECT response: ' + selResp.substring(0, 200));
      if (!selResp.includes(' OK')) throw new Error('SELECT failed');
      steps.push('SELECT OK');

      const searchResp = await send('SEARCH UNSEEN');
      steps.push('SEARCH response: ' + searchResp.substring(0, 200));
      const uids = [];
      for (const line of searchResp.split('\r\n')) {
        if (line.startsWith('* SEARCH')) {
          uids.push(...line.replace('* SEARCH', '').trim().split(/\s+/).filter(Boolean));
        }
      }
      steps.push('Found ' + uids.length + ' unseen UIDs');

      const limitedUids = uids.slice(0, MAX_MESSAGES);
      const messages = [];
      for (const uid of limitedUids) {
        const fetchResp = await send('FETCH ' + uid + ' (BODY.PEEK[])');
        messages.push(parseMsg(fetchResp, uid));
        steps.push('FETCHED UID ' + uid + ': subject="' + messages[messages.length - 1].subject + '"');
        await send('STORE ' + uid + ' +FLAGS (\\Seen)');
      }

      await send('LOGOUT');
      socket.destroy();
      if (!settled) {
        settled = true;
        resolve({ messages, totalUids: uids.length, remaining: uids.length - limitedUids.length });
      }
    }).catch(fail);
  });
}

async function supabaseFetch(path, opts = {}) {
  const url = SUPABASE_URL + path;
  const headers = {
    'Content-Type': 'application/json',
    apikey: SUPABASE_SERVICE_ROLE_KEY,
    Authorization: 'Bearer ' + SUPABASE_SERVICE_ROLE_KEY,
    ...(opts.headers || {}),
  };
  const resp = await fetch(url, { ...opts, headers });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error('Supabase error: ' + (data.error || data.message || resp.status));
  return data;
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

  try {
    const auth = req.headers.get('Authorization');
    const token = auth ? auth.replace('Bearer ', '') : '';

    let userId;
    if (token) {
      const userData = await supabaseFetch('/auth/v1/user', {
        headers: { Authorization: 'Bearer ' + token, apikey: SUPABASE_ANON_KEY },
      }).catch(() => null);
      userId = userData?.id;
    }
    if (!userId) {
      const users = await supabaseFetch('/auth/v1/users?limit=1');
      userId = users[0]?.id;
    }
    if (!userId) {
      return new Response(JSON.stringify({ ok: false, error: 'No authenticated user found' }), { status: 401, headers: CORS });
    }

    const steps = [];
    steps.push('User: ' + userId);

    const accts = await supabaseFetch('/rest/v1/newsroom_domain_mailboxes?select=id,local_part,email,password,display_name&active=eq.true');
    if (!accts || accts.length === 0) {
      steps.push('No active mailboxes');
      return new Response(JSON.stringify({ ok: true, skipped: true, imported: 0, steps }), { status: 200, headers: CORS });
    }
    steps.push('Active mailboxes: ' + accts.map(a => a.email + (a.password ? ' [password set]' : ' [NO PASSWORD]')).join(', '));

    let total = 0;
    const errors = [];

    for (const a of accts) {
      if (!a.password) {
        errors.push(`${a.email}: No password`);
        steps.push(`${a.email}: skipped, no password`);
        continue;
      }
      try {
        steps.push('--- Processing ' + a.email + ' ---');
        const { messages, remaining } = await imapFetch(a.email, a.password, steps);
        steps.push(`${a.email}: fetched ${messages.length} messages`);

        for (let i = 0; i < messages.length; i++) {
          const m = messages[i];
          const toName = String(m.to_name || a.display_name || a.local_part || a.email || 'Unknown');
          const toEmail = String(m.to_email || a.email || '');
          const fromEmail = String(m.from_email || 'unknown@unknown');
          const fromName = String(m.from_name || 'Unknown');

          steps.push(`Inserting msg ${i + 1}: from="${fromName}" <${fromEmail}> to="${toName}" <${toEmail}> subject="${m.subject}"`);

          const inserted = await supabaseFetch('/rest/v1/newsroom_mail_messages', {
            method: 'POST',
            headers: { 'Prefer': 'return=representation' },
            body: JSON.stringify({
              sender_id: userId,
              sender_name: fromName,
              sender_email: fromEmail,
              to_name: toName,
              to_email: toEmail,
              cc_email: m.cc_email,
              subject: String(m.subject || '(no subject)'),
              body: String(m.body || ''),
              draft: false,
              kind: 'email',
              attachments: 0,
            }),
          });

          if (!inserted || !inserted[0] || inserted[0].error) {
            const errMsg = inserted?.[0]?.error || 'Insert failed';
            steps.push(`Insert FAILED: ${errMsg}`);
            errors.push(`${a.email} msg ${i + 1}: Insert failed: ${errMsg}`);
            continue;
          }
          const msgId = inserted[0].id;
          steps.push(`Insert OK, message_id=${msgId}`);

          await supabaseFetch('/rest/v1/newsroom_mail_boxes', {
            method: 'POST',
            body: JSON.stringify({
              message_id: msgId,
              user_id: userId,
              folder: 'inbox',
              unread: true,
            }),
          });
          steps.push('Box insert OK');
        }
        total += messages.length;
        if (remaining > 0) {
          steps.push(`${a.email}: ${remaining} more unseen messages remain`);
          errors.push(`${a.email}: ${remaining} more unseen messages (fetched ${messages.length}, limit ${MAX_MESSAGES} per sync)`);
        }
      } catch (e) {
        steps.push(`${a.email} ERROR: ${e.message || e}`);
        errors.push(`${a.email}: ${e.message || e}`);
      }
    }

    steps.push(`DONE: total imported=${total}, errors=${errors.length}`);
    return new Response(JSON.stringify({ ok: true, skipped: false, imported: total, errors, steps }), { status: 200, headers: CORS });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: e.message || String(e) }), { status: 500, headers: CORS });
  }
}
