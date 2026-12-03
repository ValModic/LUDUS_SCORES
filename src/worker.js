/* Cloudflare Worker: GET /api/sheets (ostalo streže statična stran iz mape public)
   Prebere Google preglednice (moški in ženske) in vrne isti JSON kot data/sheets.json.
   - GOOGLE_API_KEY je skrivnost v nastavitvah Cloudflare Pages (nikoli v kodi).
   - Rezultat se kratko hrani v pomnilniku: do 15 s star se vrne takoj, do 60 s star se vrne takoj
     in se v ozadju osveži, starejši se prebere znova. Če Google odpove, se vrne zadnji znani rezultat. */
import LudusModel from '../js/model.js';
import { computeEvents, message } from './notify.js';
const API = 'https://sheets.googleapis.com/v4/spreadsheets';
const IDS = [
  ['1QQPWH7mWrXT3Ps5hj54lgqTwiOK2XcDL6GjuTlIysSk', 'M'],
  ['1sme5933ryXPOz0WtMZi9EerWJIfTpMeGTkVLIihL97k', 'M'],
  ['1MkmzV9qkxEVx2uX-zlMdLhQSYCcST2YdOlTVieNriXE', 'M'],
  ['1i9ZybmQahRQLGwn8k07fx83JyQT46dR684n9318zXgI', 'M'],
  ['1Zm8WaBjK1eB6csZhS1A5hbrHM8ichMj0YpmKU-qe-SE', 'M'],
  ['1Xl62gC_dKISsLtHoEtLr2L_kwp-AwnwdvZNY9cA5reQ', 'M'],
  ['11otSPyAOsuVbLgpsEnytrbq1ee6822nPFsUHZK1X9mo', 'Z'],
  ['1w6_Jq_6EOS7XT6hn4GFFvT0EHHJBJumJ10DWJmmr_to', 'Z'],
  ['1lTxytVBmor4WI23Vga2XZXprPGS1V9c3KcaS0a_eXO8', 'Z']
];
/* strani, ki smejo brati /api/sheets iz brskalnika (GitHub Pages in lokalni preizkus) */
const ALLOWED = ['https://valmodic.github.io', 'http://localhost:5176'];
const FRESH_MS = 15000, STALE_MS = 60000, TABS_MS = 5 * 60000;
const isRound = t => /\d+\.\s*KROG/i.test(t) && !/^(X\.|PRAZNO|TEST)/i.test(t);

let mem = null;          /* { at, body } zadnji uspešen rezultat (velja za ta izolat) */
let lockUntil = 0;       /* da več zahtev hkrati ne zažene ozadnje osvežitve (navadna številka, ne obljuba) */
const tabNames = new Map();

const TRANSIENT = new Set([429, 500, 502, 503, 504]);
async function gfetch(url) {
  let r = await fetch(url);
  if (TRANSIENT.has(r.status)) { await new Promise(res => setTimeout(res, 400)); r = await fetch(url); }
  return r;
}
async function gj(url) {
  const r = await gfetch(url), j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error((j.error && j.error.message) || 'Google API ' + r.status);
  return j;
}

async function fetchAll(key) {
  const now = Date.now(), k = encodeURIComponent(key);
  const docs = await Promise.all(IDS.map(async ([id, g]) => {
    let c = tabNames.get(id);
    if (!c || now - c.at > TABS_MS) {
      const meta = await gj(`${API}/${id}?fields=properties.title,sheets.properties.title&key=${k}`);
      c = { at: now, title: meta.properties.title, tabs: (meta.sheets || []).map(s => s.properties.title).filter(isRound) };
      tabNames.set(id, c);
    }
    if (!c.tabs.length) throw new Error('V preglednici ' + id + ' ni zavihkov za kroge.');
    const q = new URLSearchParams(); c.tabs.forEach(t => q.append('ranges', `'${t.replace(/'/g, "''")}'`)); q.set('key', key);
    q.set('prettyPrint', 'false');
    const res = await gfetch(`${API}/${id}/values:batchGet?${q}`), raw = await res.text(); /* besedilo, brez razčlenjevanja: prihrani procesorski čas */
    if (!res.ok) { let m = 'Google API ' + res.status; try { m = JSON.parse(raw).error.message || m; } catch (e) { } tabNames.delete(id); throw new Error(m); }
    return `{"id":${JSON.stringify(id)},"g":${JSON.stringify(g)},"title":${JSON.stringify(c.title)},"names":${JSON.stringify(c.tabs)},"raw":${raw}}`;
  }));
  return `{"fetchedAt":${JSON.stringify(new Date().toISOString())},"docs":[${docs.join(',')}]}`;
}

async function refresh(key) {
  const body = await fetchAll(key);
  mem = { at: Date.now(), body };
  return body;
}

const reply0 = (body, status = 200, extra = {}) => new Response(typeof body === 'string' ? body : JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra }
});

async function handleSheets(ctx) {
  const origin = ctx.request.headers.get('origin'), cors = ALLOWED.includes(origin) ? { 'access-control-allow-origin': origin, vary: 'Origin' } : { vary: 'Origin' };
  const reply = (b, s, e) => reply0(b, s, { ...cors, ...e });
  const key = ctx.env && ctx.env.GOOGLE_API_KEY;
  if (!key) return reply({ error: 'Manjka skrivnost GOOGLE_API_KEY v nastavitvah Cloudflare Workerja.' }, 500);
  const age = mem ? Date.now() - mem.at : Infinity;
  if (mem && age < FRESH_MS) return reply(mem.body);
  if (mem && age < STALE_MS) { if (Date.now() >= lockUntil) { lockUntil = Date.now() + 10000; ctx.waitUntil(refresh(key).catch(() => { })); } return reply(mem.body); }
  try { return reply(await refresh(key)); }
  catch (e) {
    if (mem) return reply(mem.body, 200, { 'x-stale': '1' });
    return reply({ error: e.message || 'Branje preglednic ni uspelo.' }, 502);
  }
}

/* ---------- obvestila (Web Push) ----------
   Spremenljivke Workerja: VAPID_PUBLIC (navadna), VAPID_PRIVATE_JWK (skrivnost), vezava KV z imenom PUSH.
   V KV je vsaka naprava en zapis: s:<kontrolna vsota naslova> = { sub, ids:['M:priimek-priimek', ...], at } */
const SUBJECT = 'https://valmodic.github.io/LUDUS_SCORES/';
const enc = new TextEncoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; a.forEach(x => { o.set(x, p); p += x.length; }); return o; };
async function subKey(endpoint) { return 's:' + b64u(await crypto.subtle.digest('SHA-256', enc.encode(endpoint))); }

async function vapidAuth(env, endpoint) {
  const jwk = JSON.parse(env.VAPID_PRIVATE_JWK);
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUBJECT })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head + '.' + body));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${env.VAPID_PUBLIC}`;
}
/* šifriranje vsebine po RFC 8291 (aes128gcm) */
async function encrypt(sub, payload) {
  const ua = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth);
  const eph = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secret = await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256);
  const hk = (ikm, salt, info, bits) => crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']).then(k => crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, bits));
  const ikm = new Uint8Array(await hk(new Uint8Array(secret), auth, cat(enc.encode('WebPush: info\0'), ua, asPub), 256));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hk(ikm, salt, enc.encode('Content-Encoding: aes128gcm\0'), 128), nonce = await hk(ikm, salt, enc.encode('Content-Encoding: nonce\0'), 96);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, cat(enc.encode(JSON.stringify(payload)), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 0x10, 0, 65]), asPub, ct);
}
/* vrne true = poslano, false = naprava ne obstaja več (zapis se zbriše), null = začasna napaka */
async function sendPush(env, sub, payload, ttl = 3600) {
  const r = await fetch(sub.endpoint, { method: 'POST', headers: { authorization: await vapidAuth(env, sub.endpoint), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(ttl), urgency: 'high' }, body: await encrypt(sub, payload) });
  if (r.ok) return true;
  return r.status === 404 || r.status === 410 ? false : null;
}

async function handlePush(request, env, url) {
  const origin = request.headers.get('origin'), cors = ALLOWED.includes(origin) ? { 'access-control-allow-origin': origin, vary: 'Origin', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type' } : { vary: 'Origin' };
  const reply = (b, s = 200) => reply0(b, s, cors);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return reply({ error: 'Napačna metoda.' }, 405);
  const miss = ['PUSH', 'VAPID_PRIVATE_JWK', 'VAPID_PUBLIC'].filter(n => !env[n]);
  if (miss.length) return reply({ error: 'Na strežniku manjka: ' + miss.join(', ') + '.' }, 501);
  let j; try { j = await request.json(); } catch (e) { return reply({ error: 'Neveljavna zahteva.' }, 400); }
  const sub = j && j.sub; if (!sub || typeof sub.endpoint !== 'string' || !/^https:\/\//.test(sub.endpoint) || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) return reply({ error: 'Neveljavna naročnina.' }, 400);
  const k = await subKey(sub.endpoint), path = url.pathname;
  if (path === '/api/push/unsub') { await env.PUSH.delete(k); return reply({ ok: true }); }
  const okId = s => typeof s === 'string' && /^[MZ]:.{1,80}$/.test(s), ids = (Array.isArray(j.ids) ? j.ids : []).filter(okId).slice(0, 40), me = (Array.isArray(j.me) ? j.me : []).filter(okId).slice(0, 2);
  if (path === '/api/push/sub') { await env.PUSH.put(k, JSON.stringify({ sub: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }, ids, me, at: Date.now() }), { expirationTtl: 60 * 86400 }); return reply({ ok: true }); }
  if (path === '/api/push/test') {
    const rec = await env.PUSH.get(k, 'json'); if (!rec) return reply({ error: 'Naprava ni prijavljena.' }, 404);
    if (rec.lastTest && Date.now() - rec.lastTest < 10000) return reply({ error: 'Počakaj nekaj sekund.' }, 429);
    rec.lastTest = Date.now(); await env.PUSH.put(k, JSON.stringify(rec), { expirationTtl: 60 * 86400 });
    const ok = await sendPush(env, rec.sub, { title: 'LUDUS Scores', body: 'Obvestila delujejo. Sporočili ti bomo, kdaj si na vrsti.', tag: 'test', url: './#/mine' });
    if (ok === false) { await env.PUSH.delete(k); return reply({ error: 'Naprava ni več dosegljiva. Obvestila vklopi znova.' }, 410); }
    return ok ? reply({ ok: true }) : reply({ error: 'Pošiljanje ni uspelo.' }, 502);
  }
  return reply({ error: 'Neznana pot.' }, 404);
}

/* ---------- samodejna obvestila (cron, vsako minuto) ----------
   Prebere samo današnje zavihke, izračuna vrste na igriščih (src/notify.js) in pošlje še neposlana obvestila.
   Poslana obvestila si zapomni v KV (d:…), da vsako pride samo enkrat. */
const todayLJ = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Ljubljana', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return { iso: `${p.year}-${p.month}-${p.day}`, day: +p.day, mon: +p.month, min: +p.hour * 60 + +p.minute };
};
async function fetchToday(key, day, mon) {
  const now = Date.now(), k = encodeURIComponent(key);
  const out = await Promise.all(IDS.map(async ([id, g]) => {
    let c = tabNames.get(id);
    if (!c || now - c.at > TABS_MS) {
      const meta = await gj(`${API}/${id}?fields=properties.title,sheets.properties.title&key=${k}`);
      c = { at: now, title: meta.properties.title, tabs: (meta.sheets || []).map(s => s.properties.title).filter(isRound) }; tabNames.set(id, c);
    }
    const tabs = c.tabs.filter(t => { const d = /\((\d+)\.\s*(\d+)\.\)/.exec(t); return d && +d[1] === day && +d[2] === mon; });
    if (!tabs.length) return null;
    const q = new URLSearchParams(); tabs.forEach(t => q.append('ranges', `'${t.replace(/'/g, "''")}'`)); q.set('key', key); q.set('prettyPrint', 'false');
    const j = await gj(`${API}/${id}/values:batchGet?${q}`);
    return { g, tabs: (j.valueRanges || []).map((r, i) => ({ name: tabs[i], rows: r.values || [] })) };
  }));
  return out.filter(Boolean);
}
async function todayMatches(env, t) {
  const docs = await fetchToday(env.GOOGLE_API_KEY, t.day, t.mon), all = [];
  ['M', 'Z'].forEach(s => {
    const d = docs.filter(x => x.g === s); if (!d.length) return;
    const m = LudusModel.buildFromSheets(d, LudusModel.SEX[s]), nm = Object.fromEntries(m.pairs.map(p => [p.id, p.name]));
    m.matches.filter(x => x.date === t.iso).forEach(x => all.push({ ...x, sex: s, names: [nm[x.a], nm[x.b]] }));
  });
  return all;
}
const doneMem = new Set();
async function runNotify(env) {
  if (!env.PUSH || !env.VAPID_PRIVATE_JWK || !env.GOOGLE_API_KEY) return;
  const t = todayLJ(), { events } = computeEvents(await todayMatches(env, t), t.min);
  const fresh = [];
  for (const e of events) {
    const dk = `d:${e.sex}:${t.iso}:${e.a}:${e.b}:${e.type}`.slice(0, 500);
    if (doneMem.has(dk) || await env.PUSH.get(dk)) { doneMem.add(dk); continue; }
    fresh.push({ e, dk });
  }
  if (!fresh.length) return;
  const subs = []; let cursor;
  do { const l = await env.PUSH.list({ prefix: 's:', cursor }); cursor = l.list_complete ? undefined : l.cursor; for (const k of l.keys) { const r = await env.PUSH.get(k.name, 'json'); if (r) subs.push({ k: k.name, r }); } } while (cursor);
  let budget = 28; /* brezplačni načrt dovoli 50 zunanjih zahtev na zagon */
  for (const { e, dk } of fresh) {
    const targets = subs.filter(s => (s.r.ids || []).some(i => i === e.sex + ':' + e.a || i === e.sex + ':' + e.b));
    if (targets.length > budget) break; /* ostane za naslednjo minuto */
    await env.PUSH.put(dk, '1', { expirationTtl: 2 * 86400 }); doneMem.add(dk);
    const base = { tag: `m:${e.sex}:${e.a}:${e.b}`, url: './#/mine' };
    await Promise.all(targets.map(async s => {
      const me = s.r.me || [], mine = me.includes(e.sex + ':' + e.a) ? 0 : me.includes(e.sex + ':' + e.b) ? 1 : -1;
      budget--; const ok = await sendPush(env, s.r.sub, { ...message(e, mine), ...base }, 600).catch(() => null);
      if (ok === false) await env.PUSH.delete(s.k);
    }));
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/api/sheets' && request.method === 'GET') return handleSheets({ request, env, waitUntil: p => ctx.waitUntil(p) });
    if (url.pathname === '/api/push/preview' && request.method === 'GET') { /* brez pošiljanja: pokaže vrste in dogodke (?date=2026-11-15&time=10:30 za simulacijo) */
      const t = todayLJ(), d = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.exec(url.searchParams.get('date') || ''), tm = /^([0-9]{1,2}):([0-9]{2})$/.exec(url.searchParams.get('time') || '');
      if (d) { const p = d[0].split('-'); t.iso = d[0]; t.mon = +p[1]; t.day = +p[2]; } if (tm) t.min = +tm[1] * 60 + +tm[2];
      try { return reply0({ date: t.iso, minute: t.min, ...computeEvents(await todayMatches(env, t), t.min) }); } catch (e) { return reply0({ error: String(e.message || e) }, 502); }
    }
    if (url.pathname.startsWith('/api/push/')) return handlePush(request, env, url);
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(runNotify(env).catch(e => console.log('notify: ' + (e && e.message)))); }
};
