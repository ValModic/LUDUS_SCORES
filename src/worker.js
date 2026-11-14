/* Cloudflare Worker: GET /api/sheets (ostalo streže statična stran iz mape public)
   Prebere Google preglednice (moški in ženske) in vrne isti JSON kot data/sheets.json.
   - GOOGLE_API_KEY je skrivnost v nastavitvah Cloudflare Pages (nikoli v kodi).
   - Rezultat se kratko hrani v pomnilniku: do 15 s star se vrne takoj, do 60 s star se vrne takoj
     in se v ozadju osveži, starejši se prebere znova. Če Google odpove, se vrne zadnji znani rezultat. */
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

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/api/sheets' && request.method === 'GET') return handleSheets({ request, env, waitUntil: p => ctx.waitUntil(p) });
    return env.ASSETS.fetch(request);
  }
};
