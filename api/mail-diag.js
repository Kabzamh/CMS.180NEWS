/**
 * Diagnostic: test IMAP connectivity from Vercel step by step.
 */
import tls from 'tls';
import dns from 'dns/promises';

const HOST = 'imap.180news.co.za';
const PORT = 993;

const CORS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export default async function handler(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

  const steps = [];
  const errors = [];

  // Step 1: DNS resolution
  try {
    const addresses = await dns.lookup(HOST, { all: true });
    steps.push('DNS: resolved ' + HOST + ' to ' + addresses.map(a => a.address).join(', '));
  } catch (e) {
    steps.push('DNS: FAILED - ' + e.message);
    errors.push('DNS resolution failed: ' + e.message);
    return new Response(JSON.stringify({ ok: false, steps, errors }), { status: 200, headers: CORS });
  }

  // Step 2: TCP/TLS connection with timeout
  let socket;
  try {
    socket = await new Promise((resolve, reject) => {
      const s = tls.connect({ host: HOST, port: PORT, servername: HOST }, () => {
        resolve(s);
      });
      s.setTimeout(10000);
      s.on('timeout', () => { s.destroy(); reject(new Error('TCP/TLS timeout after 10s')); });
      s.on('error', reject);
      setTimeout(() => {
        if (!s.destroyed) { s.destroy(); reject(new Error('TCP/TLS connect timeout')); }
      }, 10000);
    });
    steps.push('TCP/TLS: connected to ' + HOST + ':' + PORT);
  } catch (e) {
    steps.push('TCP/TLS: FAILED - ' + e.message);
    errors.push('TCP/TLS connection failed: ' + e.message);
    return new Response(JSON.stringify({ ok: false, steps, errors }), { status: 200, headers: CORS });
  }

  // Step 3: Read greeting
  try {
    const greeting = await new Promise((resolve, reject) => {
      let data = '';
      const timer = setTimeout(() => { socket.destroy(); reject(new Error('Greeting timeout')); }, 10000);
      socket.on('data', (chunk) => {
        data += chunk.toString('utf-8');
        if (data.includes('\r\n')) {
          clearTimeout(timer);
          socket.removeAllListeners('data');
          resolve(data.substring(0, 200));
        }
      });
      socket.on('error', (e) => { clearTimeout(timer); reject(e); });
    });
    steps.push('GREETING: ' + greeting.trim());
  } catch (e) {
    steps.push('GREETING: FAILED - ' + e.message);
    errors.push('Greeting read failed: ' + e.message);
    socket.destroy();
    return new Response(JSON.stringify({ ok: false, steps, errors }), { status: 200, headers: CORS });
  }

  // Step 4: Try LOGIN with wrong credentials (just to confirm server responds)
  try {
    const loginResult = await new Promise((resolve, reject) => {
      let data = '';
      const timer = setTimeout(() => { socket.destroy(); reject(new Error('LOGIN timeout')); }, 10000);
      const onData = (chunk) => {
        data += chunk.toString('utf-8');
        if (data.includes('a1 OK') || data.includes('a1 BAD') || data.includes('a1 NO')) {
          clearTimeout(timer);
          socket.removeListener('data', onData);
          resolve(data.substring(0, 200));
        }
      };
      socket.on('data', onData);
      socket.write('a1 LOGIN "test" "test"\r\n');
    });
    steps.push('LOGIN test response: ' + loginResult.trim().substring(0, 100));
    steps.push('NOTE: LOGIN with wrong credentials expected to fail - confirms server responds');
  } catch (e) {
    steps.push('LOGIN: FAILED - ' + e.message);
    errors.push('LOGIN failed: ' + e.message);
  }

  socket.destroy();
  return new Response(JSON.stringify({ ok: errors.length === 0, steps, errors }), { status: 200, headers: CORS });
}
