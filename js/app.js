/* LUDUS Scores – prikaz */
const CFG = Object.assign({ REFRESH_MIN: 3, SHEETS_ENDPOINT: './data/sheets.json', GOOGLE_API_KEY: '', SPREADSHEET_IDS: [], SPREADSHEET_IDS_Z: [], API_ENDPOINT: '' }, window.LUDUS_CONFIG || {});
const $ = s => document.querySelector(s);
const norm = LudusModel.norm;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* mehko drsenje pri koleščku in sledilni ploščici (na telefonu ostane naravno drsenje); brez knjižnice stran deluje kot prej */
const LENIS = (() => { try { return typeof Lenis === 'function' ? new Lenis({ autoRaf: true, lerp: 0.11 }) : null; } catch (e) { return null; } })();
const jumpTo = y => { if (Math.abs(scrollY - y) < 1) return; LENIS ? LENIS.scrollTo(y, { immediate: true, force: true }) : scrollTo(0, y); };
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }, del(k) { try { localStorage.removeItem(k); } catch (e) { } } };

const IC = {
  home: '<path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.8a3.5 3.5 0 010 6.4M18.5 14.8c1.7.7 2.7 2.2 3 4.7"/>',
  scale: '<path d="M12 3v18M6 21h12M5 7h14M5 7l-3 7a3.5 3.5 0 006 0L5 7zM19 7l-3 7a3.5 3.5 0 006 0l-3-7z"/>',
  trophy: '<path d="M8 4h8v6a4 4 0 01-8 0V4zM8 6H4v1a4 4 0 004 4M16 6h4v1a4 4 0 01-4 4M12 14v4M8 21h8M10 18h4"/>',
  refresh: '<path d="M20 11a8 8 0 00-14.5-4M4 4v4h4M4 13a8 8 0 0014.5 4M20 20v-4h-4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4 4-6 8-6s7.2 2 8 6"/>'
};
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;

/* ---------- stanje ---------- */
const SEX0 = store.get('ludus_sex') === 'Z' ? 'Z' : 'M', meKey = x => x === 'Z' ? 'ludus_me_z' : 'ludus_me', folKey = x => x === 'Z' ? 'ludus_fol_z' : 'ludus_fol';
const loadFol = x => { try { const l = JSON.parse(store.get(folKey(x))); return Array.isArray(l) ? l.filter(s => typeof s === 'string') : []; } catch (e) { return []; } };
let RAW = null; /* zadnji surovi podatki (obe kategoriji); D se iz njih sestavi za izbrano kategorijo */
const buildD = j => LudusModel.buildFromSheets(j.docs.filter(d => (d.g || 'M') === S.sex), LudusModel.SEX[S.sex]);
const S = { sex: SEX0, lg: '', center: true, me: store.get(meKey(SEX0)), route: { v: 'home' }, day: null, filter: 'all', upd: null, fetched: null, err: null, loading: true, fl: { lg: '', op: '', res: '' }, ca: null, cb: null, eq: '', el: '', pq: '', fol: loadFol(SEX0), off: new Set(), mode: 'mine', adding: false, fq: '' };
let charts = [];
const cssv = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

/* ---------- datumi ---------- */
const ld = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const dayDiff = (iso, base) => Math.round((ld(iso) - ld(base)) / 864e5);
const fdLong = iso => ld(iso).toLocaleDateString('sl-SI', { weekday: 'long', day: 'numeric', month: 'long' });
const fd = iso => ld(iso).toLocaleDateString('sl-SI', { day: 'numeric', month: 'short', year: 'numeric' });
const hhmm = d => d.toLocaleTimeString('sl-SI', { hour: '2-digit', minute: '2-digit' });
const sc = v => v.sets.map(s => s.join(':')).join(' | ');
const pl = (n, a, b, c, d) => n % 100 === 1 ? a : n % 100 === 2 ? b : (n % 100 === 3 || n % 100 === 4) ? c : d;
const lgName = lg => { const [n, g] = String(lg).split('.'); return `${n}. liga${g ? ' ' + g : ''}`; };

/* ---------- podatki ---------- */
/* Neposredno branje Google Sheets (isti zavihki in obseg kot scripts/update-sheets.js). */
const isRound = t => /\d+\.\s*KROG/i.test(t) && !/^(X\.|PRAZNO|TEST)/i.test(t);
const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';
const tabCache = {}; /* imena zavihkov: meta klic enkrat na 30 min, da je manj zahtev */
async function gjson(url) {
  const r = await fetch(url), j = await r.json();
  if (!r.ok || j.error) throw new Error((j.error && j.error.message) || 'Google API ' + r.status);
  return j;
}
async function loadLive() {
  const key = encodeURIComponent(CFG.GOOGLE_API_KEY), now = Date.now();
  const docs = await Promise.all(CFG.SPREADSHEET_IDS.map(id => [id, 'M']).concat((CFG.SPREADSHEET_IDS_Z || []).map(id => [id, 'Z'])).map(async ([id, g]) => {
    let c = tabCache[id];
    if (!c || now - c.at > 30 * 60000) {
      const meta = await gjson(`${SHEETS_API}/${id}?fields=properties.title,sheets.properties.title&key=${key}`);
      c = tabCache[id] = { at: now, title: meta.properties.title, tabs: (meta.sheets || []).map(s => s.properties.title).filter(isRound) };
    }
    if (!c.tabs.length) throw new Error('V preglednici ni zavihkov za kroge.');
    const q = new URLSearchParams(); c.tabs.forEach(t => q.append('ranges', `'${t.replace(/'/g, "''")}'`)); q.set('key', CFG.GOOGLE_API_KEY);
    const v = await gjson(`${SHEETS_API}/${id}/values:batchGet?${q}`);
    if (!v.valueRanges || v.valueRanges.length !== c.tabs.length) { delete tabCache[id]; throw new Error('Neujemanje zavihkov.'); }
    return { id, g, title: c.title, tabs: v.valueRanges.map((r, i) => ({ name: c.tabs[i], rows: r.values || [] })) };
  }));
  return { fetchedAt: new Date().toISOString(), docs };
}
const loadFrom = url => async () => {
  const r = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' }), j = await r.json(); /* ?t= obide predpomnilnik GitHub Pages (CDN drži datoteko do 10 min) */
  if (!r.ok || j.error) throw new Error(j.error || 'Napaka strežnika ' + r.status + '.');
  /* Worker vrne surove odgovore Googla (names + raw); tukaj jih pretvorimo v zavihke */
  if (j.docs) j.docs = j.docs.map(d => d.raw ? { id: d.id, g: d.g, title: d.title, tabs: d.names.map((n, i) => ({ name: n, rows: (d.raw.valueRanges && d.raw.valueRanges[i] && d.raw.valueRanges[i].values) || [] })) } : d);
  return j;
};
const readCache = () => { try { return JSON.parse(store.get('ludus_cache')); } catch (_) { return null; } };
const DataSource = {
  stale: false, mode: '',
  async load() {
    const tries = [];
    if (CFG.GOOGLE_API_KEY && CFG.SPREADSHEET_IDS.length) tries.push(['live', loadLive]);
    if (CFG.API_ENDPOINT) tries.push(['api', loadFrom(CFG.API_ENDPOINT)]);
    tries.push(['file', loadFrom(CFG.SHEETS_ENDPOINT)]);
    let lastErr = null;
    for (const [mode, fn] of tries) {
      try {
        const j = await fn(); if (!j.docs || !j.docs.length) throw new Error('V preglednicah ni najdenih tekem.');
        if (mode === 'file') { /* rezerva: uporabi novejše med datoteko in zadnjo uspešno kopijo v tej napravi */
          const c = readCache();
          if (c && Date.parse(c.fetchedAt) > Date.parse(j.fetchedAt)) { DataSource.stale = true; DataSource.mode = 'cache'; S.fetched = c.fetchedAt; return c; }
        }
        store.set('ludus_cache', JSON.stringify(j)); S.fetched = j.fetchedAt; DataSource.mode = mode; return j;
      } catch (e) { lastErr = e; }
    }
    const c = readCache();
    if (c) { DataSource.stale = true; DataSource.mode = 'cache'; S.fetched = c.fetchedAt; return c; }
    throw lastErr;
  }
};
function setSex(n) {
  S.sex = n; store.set('ludus_sex', n); S.me = store.get(meKey(n)); S.lg = ''; S.day = null; S.filter = 'all'; S.fl = { lg: '', op: '', res: '' }; S.ca = S.cb = null; S.eq = ''; S.el = ''; S.pq = ''; S.fol = loadFol(n); S.off = new Set(); S.adding = false; S.fq = ''; S.mode = 'mine'; S.center = true; S.anim = true;
  if (RAW) D = buildD(RAW);
}
async function refresh(manual) {
  const b = $('#rf'); if (b) b.classList.add('spin');
  try { DataSource.stale = false; RAW = await DataSource.load(); D = buildD(RAW); S.upd = new Date(); S.err = DataSource.stale ? 'Podatkov ni bilo mogoče osvežiti, prikazani so zadnji shranjeni.' : ((CFG.GOOGLE_API_KEY || CFG.API_ENDPOINT) && DataSource.mode === 'file' ? 'Živo branje preglednic ni uspelo, prikazan je posnetek podatkov (lahko je star).' : null); }
  catch (x) { S.err = x.message || 'Podatkov ni mogoče pridobiti.'; }
  S.cached = false; S.loading = false; if (!S.shown) { S.anim = true; S.shown = true; } if (manual || !document.activeElement || document.activeElement.tagName !== 'INPUT') render(); /* med tipkanjem v iskalnik ne preriši strani */ if (manual) setTimeout(() => { const b = $('#rf'); b && b.classList.remove('spin'); }, 300);
}

/* ---------- usmerjanje (#/…) ---------- */
function parseHash() {
  const h = location.hash.replace(/^#\/?/, '').split('/'), v = h[0] || 'home';
  S.route = v === 'rezultat' && h[3] ? { v: 'result', sex: h[1] === 'Z' ? 'Z' : 'M', tid: decodeURIComponent(h[2]), id: decodeURIComponent(h[3]) } : v === 'par' && h[1] ? { v: 'pair', id: decodeURIComponent(h[1]) } : { v: ({ pari: 'pairs', primerjava: 'compare', elo: 'elo', lestvica: 'elo', profil: 'profile' })[v] || 'home' };
}
const href = (v, id) => '#/' + ({ home: '', pairs: 'pari', compare: 'primerjava', elo: 'elo', profile: 'profil' }[v] ?? 'par/' + encodeURIComponent(id));
const go = (h) => { location.hash = h; };
const resHref = (tid, id) => `#/rezultat/${S.sex}/${encodeURIComponent(tid)}/${encodeURIComponent(id)}`;
const resUrl = (tid, id) => location.href.split('#')[0] + resHref(tid, id);
addEventListener('hashchange', () => { S.pm.fresh = ''; parseHash(); S.anim = true; render(); jumpTo(0); });

/* ---------- gradniki ---------- */
const pairBtn = id => `<button data-go="par/${esc(id)}" title="Odpri profil">${esc(nm(id))}</button>`;
const formPills = f => f.length ? `<span class="form">${f.map(w => w === null ? '<span class="f n" title="Neodločeno">N</span>' : `<span class="f ${w ? '' : 'l'}" title="${w ? 'Zmaga' : 'Poraz'}">${w ? 'Z' : 'P'}</span>`).join('')}</span>` : '<span class="mut">Ni podatkov</span>';
const empty = (t, s = '') => `<div class="empty"><b>${t}</b>${s}</div>`;
const stat = (l, v, s = '') => `<div class="stat"><b>${v}</b><span>${l}${s ? ' · ' + s : ''}</span></div>`;
const sg = n => (n > 0 ? '+' : '') + n, eC = n => n > 0 ? 'var(--win)' : n < 0 ? 'var(--lose)' : 'var(--tx2)';

function matchStatus(m, today) {
  if (m.status === 'played') return 'played';
  if (m.date === today) { const mm = minutes(m.time), n = new Date(), now = n.getHours() * 60 + n.getMinutes(); return mm != null && mm <= now ? 'due' : 'soon'; }
  return m.date < today ? 'missing' : 'soon';
}
function matchCard(m, today, isNext, own) {
  const st = matchStatus(m, today), played = m.status === 'played', mine = S.me && (m.a === S.me || m.b === S.me);
  const kind = m.kind === 'g' ? `Skupina ${m.grp}` : m.kind === 'x' ? 'Križni boj' : m.kind === 'o' ? 'Obstanek' : (m.lab ? m.lab.replace(/^za/i, 'Za') : 'Za mesto');
  const pend = isNext ? '<span class="pill ac" title="Prva neodigrana tekma po razporedu. Aplikacija ne ve, ali se že igra.">Naslednja</span>' : st === 'due' ? '<span class="pill warn">Čaka rezultat</span>' : st === 'missing' ? '<span class="pill">Brez rezultata</span>' : '<span class="pill">Prihaja</span>';
  const showCourt = played ? m.date === today : (st === 'soon' || st === 'due'), crt = showCourt && m.court ? `<span class="crt" title="Igrišče ${esc(m.court)}">Igr. <b>${esc(m.court)}</b></span>` : '';
  const time = `<div class="mtime"><b>${esc(m.time || '–')}</b>${crt}</div>`;
  if (own && (m.a === own || m.b === own)) { /* tvoja tekma: ime para se ne ponavlja, samo nasprotnik in izid iz tvoje strani */
    const v = view(m, own), w = v.sets.filter(s => s[0] > s[1]).length, l = v.sets.filter(s => s[0] < s[1]).length;
    const cls = !played ? '' : v.draw ? ' draw' : v.win ? ' win' : ' lose';
    const label = (v.draw ? 'Neodločeno' : v.win ? 'Zmaga' : 'Poraz') + (v.sets.length > 1 ? ` ${w}:${l}` : '');
    const pill = played ? `<span class="pill ${v.draw ? 'blue' : v.win ? 'win' : 'lose'}">${label}</span>` : pend;
    return `<article class="match own${cls}${isNext ? ' next' : ''}">${time}
      <div class="mbody"><div class="opp"><span>proti</span>${pairBtn(v.opp)}</div><div class="mmeta"><span>${esc(kind)}</span>${played && v.sets.length ? `<span class="sline">${v.sets.map(s => s.join(':')).join(' · ')}</span>` : ''}</div></div>
      <div class="mright">${pill}</div></article>`;
  }
  const sa = m.winner === m.a, sb = m.winner === m.b;
  const pill = played ? (m.draw ? '<span class="pill blue">Neodločeno</span>' : '<span class="pill win">Odigrano</span>') : pend;
  return `<article class="match${isNext ? ' next' : ''}${mine ? ' mine' : ''}">${time}
    <div><div class="teams">
      <div class="team ${sa ? 'w' : ''}">${pairBtn(m.a)}</div>
      <div class="team ${sb ? 'w' : ''}">${pairBtn(m.b)}</div></div>
      <div class="mmeta"><span>${esc(kind)}</span>${mine ? '<span style="color:var(--ac-text)">★ Moj par</span>' : ''}</div></div>
    <div class="mright">${played && m.sets.length ? `<div class="sline">${m.sets.map(s => s.join(':')).join(' · ')}</div>` : ''}${pill}</div>
  </article>`;
}

/* podatki pred začetkom: ura prve tekme in igrišča */
function startInfo(ms) {
  const times = ms.map(m => minutes(m.time)).filter(x => x != null), courts = [...new Set(ms.flatMap(m => m.court ? String(m.court).split('/') : []))].sort(), t = times.length ? Math.min(...times) : null;
  return { start: t == null ? '' : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, courts };
}
function groupTable(t, grp) {
  const rows = standings(t, grp); if (!rows.length) return '';
  const any = rows.some(r => r.n);
  if (!any) { /* pred začetkom: pari in njihova prva tekma namesto ničel */
    const gm = tourMatches(t).filter(m => m.kind === 'g' && m.grp === grp), tmm = m => minutes(m.time) ?? 9999;
    const first = id => gm.filter(m => m.a === id || m.b === id).sort((a, b) => tmm(a) - tmm(b) || a.order - b.order)[0];
    return `<div class="card flat"><div class="sec-h" style="margin-bottom:8px"><h2 style="font-size:16px">Skupina ${grp}</h2><span class="xs mut3">Pari in prva tekma</span></div>
  <table class="tbl pre"><thead><tr><th>Par</th><th class="r">Prva tekma</th></tr></thead><tbody>
  ${rows.map(r => { const m = first(r.id); return `<tr class="trow ${S.me === r.id ? 'me' : ''}" data-go="par/${esc(r.id)}"><td class="gname">${esc(nm(r.id))}</td><td class="r">${m && m.time ? `<b>${esc(m.time)}</b>${m.court ? ` <span class="mut3 xs">· igr. ${esc(m.court)}</span>` : ''}` : '–'}</td></tr>`; }).join('')}
  </tbody></table></div>`;
  }
  return `<div class="card flat"><div class="sec-h" style="margin-bottom:8px"><h2 style="font-size:16px">Skupina ${grp}</h2><span class="xs mut3">${any ? 'Zmage · razlika setov' : 'Tekme se še niso začele'}</span></div>
  <table class="tbl"><thead><tr><th></th><th>Par</th><th class="r hm">T</th><th class="r">Z</th><th class="r">P</th><th class="r">±S</th><th class="r hm">±T</th></tr></thead><tbody>
  ${rows.map((r, i) => { const mv = (t.results[r.id] || {}).move, tag = mv === 'up' ? '<span class="mv up">▲ Napreduje</span>' : mv === 'down' ? '<span class="mv down">▼ Izpadel</span>' : ''; return `<tr class="trow ${any && i < 2 ? 'top2' : ''} ${S.me === r.id ? 'me' : ''} ${mv === 'up' ? 'mup' : mv === 'down' ? 'mdown' : ''}" data-go="par/${esc(r.id)}"><td class="rk">${i + 1}</td><td class="gname">${esc(nm(r.id))}${tag}<small>${r.n ? `${r.n} ${pl(r.n, 'tekma', 'tekmi', 'tekme', 'tekem')}` : 'še brez tekem'}</small></td><td class="r hm">${r.n}</td><td class="r"><b>${r.w}</b></td><td class="r">${r.l}</td><td class="r" style="color:${eC(r.sd)}">${any ? sg(r.sd) : '–'}</td><td class="r mut hm">${any ? sg(r.pd) : '–'}</td></tr>`; }).join('')}
  </tbody></table><p class="legend">Z zmage · P porazi · ±S razlika v setih<span class="hm"> · T tekme · ±T razlika v točkah</span></p></div>`;
}

function tournamentBlock(t, today) {
  const pr = progress(t), ms = tourMatches(t).slice();
  const steps = ['Skupinski del', 'Izločilni del', 'Zaključeno'];
  const tm = m => minutes(m.time) ?? 9999;
  ms.sort((a, b) => (a.kind === 'g' ? 0 : 1) - (b.kind === 'g' ? 0 : 1) || tm(a) - tm(b) || a.order - b.order);
  const f = S.filter, mine = x => S.me && (x.a === S.me || x.b === S.me);
  const list = ms.filter(m => f === 'all' || (f === 'played' && m.status === 'played') || (f === 'todo' && m.status !== 'played') || (f === 'mine' && mine(m)));
  const open = ms.filter(m => m.status !== 'played'), minT = open.length ? Math.min(...open.map(tm)) : null, nextIds = new Set(t.date === today && open.length ? open.filter(m => tm(m) === minT).map(m => m.id) : []);
  const body = list.length ? `<div class="mlist">${list.map(m => matchCard(m, today, nextIds.has(m.id))).join('')}</div>` : empty('Ni tekem za izbrani filter', f === 'mine' ? 'Za ta turnir tvoj par nima tekem. Par izbereš v zavihku Profil.' : '');
  const knockoutNote = pr.knDone === 0 && pr.step <= 1 && t.date >= today ? `<p class="xs mut3" style="margin-top:10px">Izločilne tekme (križni boji, tekme za mesta) se prikažejo, ko so znani pari.</p>` : '';
  return `<section class="sec">
    <div class="tour-h"><h2>${esc(lgName(t.lg))} <span class="pill ${pr.step === 3 ? 'win' : pr.step === 0 ? '' : 'ac'}">${pr.phase}</span></h2><span class="mut sm">${esc(t.name)} · ${fd(t.date)}</span>${S.me && t.groups.some(g => g.ids.includes(S.me)) && tourMatches(t).some(m => m.status === 'played' && (m.a === S.me || m.b === S.me)) ? `<a class="btn" href="${resHref(t.id, S.me)}">Deli moj rezultat</a>` : ''}</div>
    ${pr.done === 0 ? (() => { const si = startInfo(ms); return `<div class="card pre-card" style="margin-top:12px"><div class="pre-row"><div><span>Začetek</span><b>${si.start || '–'}</b></div>${si.courts.length ? `<div><span>${pl(si.courts.length, 'Igrišče', 'Igrišči', 'Igrišča', 'Igrišč')}</span><b>${si.courts.join(', ')}</b></div>` : `<div><span>${pl(t.groups.length, 'Skupina', 'Skupini', 'Skupine', 'Skupin')}</span><b>${t.groups.length}</b></div>`}<div><span>Tekem</span><b>${pr.total}</b></div></div>${knockoutNote}</div>`; })() : `<div class="card" style="margin-top:12px">
      <div class="stepper">${steps.map((s, i) => `<div class="step ${pr.step > i + 1 || pr.step === 3 ? 'done' : pr.step === i + 1 ? 'cur' : ''}"><i>${pr.step > i + 1 || pr.step === 3 ? '✓' : i + 1}</i>${s}</div>`).join('')}</div>
      <div class="bar" role="progressbar" aria-valuenow="${pr.pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pr.pct}%"></i></div>
      <div class="prog-meta"><span><b class="num" style="color:var(--tx)">${pr.done}</b> od ${pr.total} tekem odigranih</span><span class="num">${pr.pct} %</span></div>${knockoutNote}
    </div>`}
    <div class="split" style="margin-top:14px">${groupTable(t, 'A')}${groupTable(t, 'B')}</div>
    <div class="sec-h" style="margin-top:22px"><h2 style="font-size:16px">Tekme</h2></div>${body}
  </section>`;
}

/* ---------- pogled: domov ---------- */
/* oznaka lig za dan: '2.A', '4. liga' (A in B skupaj), '1. liga' */
function dayLeagues(ts) {
  const by = {}; ts.forEach(t => { const [lv, g] = String(t.lg).split('.'); (by[lv] = by[lv] || new Set()).add(g || ''); });
  return Object.keys(by).sort().map(lv => { const g = [...by[lv]].filter(Boolean); return g.length === 1 ? `${lv}.${g[0]}` : `${lv}. liga`; }).join(', ');
}
function vHomeAll() {
  const today = todayISO(), T = D.tournaments.filter(t => !S.lg || parseInt(t.lg) === +S.lg), days = [...new Set(T.map(t => t.date))].sort();
  if (!S.day || !days.includes(S.day)) S.day = days.includes(today) ? today : (days.find(d => d > today) || days[days.length - 1]);
  const day = S.day, isToday = day === today, ts = T.filter(t => t.date === day);
  const ms = ts.flatMap(tourMatches), done = ms.filter(m => m.status === 'played').length;
  const total = ts.reduce((n, t) => n + progress(t).total, 0), left = total - done, diff = dayDiff(day, today);
  const when = isToday ? 'Danes' : diff > 0 ? (diff === 1 ? 'Jutri' : `Čez ${diff} ${pl(diff, 'dan', 'dneva', 'dni', 'dni')}`) : diff === -1 ? 'Včeraj' : `Pred ${-diff} ${pl(-diff, 'dnevom', 'dnevoma', 'dnevi', 'dnevi')}`;
  const strip = `<div class="days" role="tablist" aria-label="Turnirski dnevi">${days.map(d => {
    const o = ld(d), n = T.filter(t => t.date === d), all = n.flatMap(tourMatches), full = n.every(t => t.played);
    return `<button class="day ${d === day ? 'on' : ''} ${d === today ? 'today' : ''}" data-day="${d}" role="tab" aria-selected="${d === day}"><small>${o.toLocaleDateString('sl-SI', { weekday: 'short' })}</small><b>${o.getDate()}. ${o.getMonth() + 1}.</b><span class="dl">${dayLeagues(n)}</span><em>${d === today ? 'danes' : full ? 'odigrano' : 'prihaja'}</em></button>`;
  }).join('')}</div>`;
  const lgs = [...new Set(D.tournaments.map(t => parseInt(t.lg)))].sort((a, b) => a - b);
  const lgChips = `<div class="chips scroll" data-row="lg" style="margin-top:18px" role="group" aria-label="Liga"><button class="chip ${!S.lg ? 'on' : ''}" data-lg="">Vse lige</button>${lgs.map(l => `<button class="chip ${+S.lg === l ? 'on' : ''}" data-lg="${l}">${l}. liga</button>`).join('')}</div>`;
  const live = isToday && left > 0;
  let h = `<div class="hero"><span class="eyebrow"><span class="dot ${live ? '' : 'off'}"></span>${when}${live ? ' · turnir poteka' : ''}</span>
    <h1>${fdLong(day)}</h1>
    <p class="mut">${ts.length ? ts.map(t => esc(lgName(t.lg))).join(' · ') : 'Ta dan ni turnirja.'}</p>
    ${!ts.length ? '' : done === 0 && total > 0 ? (() => { const si = startInfo(ms), ng = ts.reduce((n, t) => n + t.groups.length, 0), np = new Set(ts.flatMap(t => t.groups.flatMap(g => g.ids))).size; return `<div class="kpis"><div class="kpi ac"><b>${si.start || '–'}</b><span>začetek</span></div>${si.courts.length ? `<div class="kpi"><b>${si.courts.length}</b><span>${pl(si.courts.length, 'igrišče', 'igrišči', 'igrišča', 'igrišč')}</span></div>` : `<div class="kpi"><b>${ng}</b><span>${pl(ng, 'skupina', 'skupini', 'skupine', 'skupin')}</span></div>`}<div class="kpi"><b>${total}</b><span>tekem</span></div><div class="kpi"><b>${np}</b><span>${pl(np, 'par', 'para', 'pari', 'parov')}</span></div></div>`; })() : `<div class="kpis"><div class="kpi"><b>${ts.length}</b><span>${pl(ts.length, 'turnir', 'turnirja', 'turnirji', 'turnirjev')}</span></div><div class="kpi ac"><b>${done}</b><span>odigranih tekem</span></div><div class="kpi"><b>${left}</b><span>preostalih tekem</span></div><div class="kpi"><b>${total ? Math.round(100 * done / total) : 0} %</b><span>napredek dneva</span></div></div>`}
  </div>${lgChips}${strip}
  <div class="flt" style="margin-top:14px"><div class="chips scroll" data-row="flt" role="group" aria-label="Filter tekem">${[['all', 'Vse tekme'], ['played', 'Odigrane'], ['todo', 'Prihajajoče'], ['mine', '★ Moj par']].map(([k, l]) => `<button class="chip ${S.filter === k ? 'on' : ''}" data-filter="${k}">${l}</button>`).join('')}</div></div>`;
  h += ts.length ? ts.map(t => tournamentBlock(t, today)).join('') : empty('Ni turnirjev', 'Izberi drug dan v pregledu zgoraj.');
  return h;
}

/* ---------- rezultat turnirja za par (slika + povezava) ---------- */
function resultData(tid, id) {
  const t = D.tournaments.find(x => x.id === tid), g = t && t.groups.find(g => g.ids.includes(id)); if (!g || !P(id)) return null;
  const r = t.results[id], ord = { g: 0, x: 1, o: 2, p: 3 }, lv = parseInt(t.lg);
  const kindLab = m => m.kind === 'g' ? 'Skupina ' + m.grp : m.kind === 'x' ? 'Križni boj' : m.kind === 'o' ? 'Obstanek' : (m.lab || 'Za mesto').replace(/^za/i, 'Za').trim();
  const ms = D.matches.filter(m => m.tid === tid && m.status === 'played' && (m.a === id || m.b === id))
    .sort((p, q) => ord[p.kind] - ord[q.kind] || (minutes(p.time) ?? 9999) - (minutes(q.time) ?? 9999) || p.order - q.order).map(m => ({ v: view(m, id), lab: kindLab(m) }));
  const pos = standings(t, g.grp).findIndex(x => x.id === id) + 1;
  const w = ms.filter(x => x.v.win).length, d = ms.filter(x => x.v.draw).length, l = ms.length - w - d;
  const sw = ms.reduce((n, x) => n + x.v.sets.filter(s => s[0] > s[1]).length, 0), sl = ms.reduce((n, x) => n + x.v.sets.filter(s => s[0] < s[1]).length, 0);
  const move = r ? (r.move === 'up' ? { t: 'Napreduje v ' + (lv - 1) + '. ligo', k: 'up' } : r.move === 'down' ? { t: 'Izpad v ' + (lv + 1) + '. ligo', k: 'down' } : { t: 'Ostaja v ' + lv + '. ligi', k: 'same' }) : null;
  return { t, id, name: nm(id), league: lgName(t.lg), date: fd(t.date), round: t.name, big: r ? r.rank + '.' : pos + '.', bigLab: r ? 'mesto' : 'v skupini ' + g.grp, done: !!r, move, ms, w, l, d, sw, sl };
}
const shareText = x => `${x.name}: ${x.done ? x.big + ' mesto' : x.big + ' v skupini'} · ${x.league} · ${x.date}. Zmage ${x.w}, porazi ${x.l}.`;
const cardFile = x => `ludus-${norm(x.name).replace(/[^a-z0-9]+/g, '-')}-${x.t.date}.png`;

async function drawCard(cv, x) {
  const W = 1080, H = 1350, P0 = 72; cv.width = W; cv.height = H; const c = cv.getContext('2d');
  try { await Promise.all([document.fonts.load('700 40px "Space Grotesk"'), document.fonts.load('500 40px Inter'), document.fonts.load('400 40px Inter')]); } catch (e) { }
  const bg = cssv('--bg'), sf = cssv('--surface'), tx = cssv('--tx'), t2 = cssv('--tx2'), t3 = cssv('--tx3'), ac = cssv('--ac-text'), win = cssv('--win'), lose = cssv('--lose'), ln = cssv('--line2');
  const disp = cssv('--display'), ui = cssv('--font');
  const rr = (X, Y, w, h, r) => { c.beginPath(); c.moveTo(X + r, Y); c.arcTo(X + w, Y, X + w, Y + h, r); c.arcTo(X + w, Y + h, X, Y + h, r); c.arcTo(X, Y + h, X, Y, r); c.arcTo(X, Y, X + w, Y, r); c.closePath(); };
  const fit = (s, maxW) => { if (c.measureText(s).width <= maxW) return s; while (s.length > 1 && c.measureText(s + '…').width > maxW) s = s.slice(0, -1); return s + '…'; };
  c.fillStyle = bg; c.fillRect(0, 0, W, H);
  c.fillStyle = sf; rr(36, 36, W - 72, H - 72, 40); c.fill(); c.strokeStyle = ln; c.lineWidth = 2; c.stroke();
  const L = 36 + P0 - 36 + 36, R = W - L; /* notranji rob */
  c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  c.fillStyle = tx; c.font = '700 34px ' + disp; c.fillText('LUDUS', L, 120); const lw = c.measureText('LUDUS ').width; c.fillStyle = ac; c.fillText('Scores', L + lw, 120);
  c.textAlign = 'right'; c.fillStyle = t3; c.font = '400 30px ' + ui; c.fillText(x.date, R, 120);
  c.textAlign = 'left'; c.fillStyle = t2; c.font = '500 34px ' + ui; c.fillText(x.league + ' · ' + x.round, L, 200);
  let fs = 72; c.fillStyle = tx; do { c.font = '700 ' + fs + 'px ' + disp; fs -= 2; } while (c.measureText(x.name).width > R - L && fs > 40);
  c.fillText(x.name, L, 290);
  /* mesto */
  c.fillStyle = ac; c.font = '700 240px ' + disp; c.fillText(x.big, L, 560); const bw = c.measureText(x.big).width;
  c.fillStyle = tx; c.font = '500 64px ' + ui; c.fillText(x.bigLab, L + bw + 20, 560);
  if (x.move) { c.fillStyle = x.move.k === 'up' ? win : x.move.k === 'down' ? lose : t2; c.font = '600 44px ' + ui; c.fillText((x.move.k === 'up' ? '▲ ' : x.move.k === 'down' ? '▼ ' : '') + x.move.t, L, 640); }
  c.fillStyle = t2; c.font = '400 38px ' + ui;
  const sum = [x.w + ' ' + pl(x.w, 'zmaga', 'zmagi', 'zmage', 'zmag'), x.l + ' ' + pl(x.l, 'poraz', 'poraza', 'porazi', 'porazov')]; if (x.d) sum.push(x.d + ' neodločeno'); sum.push('seti ' + x.sw + ':' + x.sl);
  c.fillText(sum.join(' · '), L, 714);
  /* tekme */
  c.strokeStyle = ln; c.beginPath(); c.moveTo(L, 760); c.lineTo(R, 760); c.stroke();
  const top = 800, bottom = 1236, n = Math.max(x.ms.length, 1), compact = n > 6, rh = Math.min(compact ? 64 : 92, (bottom - top) / n);
  x.ms.forEach((m, i) => {
    const y = top + i * rh, cy = y + (compact ? rh / 2 : 28), col = m.v.draw ? t3 : m.v.win ? win : lose;
    c.fillStyle = col; c.beginPath(); c.arc(L + 12, cy - 12, 12, 0, 7); c.fill();
    const sc = m.v.sets.map(s => s.join(':')).join(' · ');
    c.textAlign = 'right'; c.fillStyle = tx; c.font = '500 ' + (compact ? 32 : 36) + 'px ' + ui; c.fillText(sc, R, cy);
    const sw = c.measureText(sc).width;
    c.textAlign = 'left'; c.fillStyle = tx; c.font = '500 ' + (compact ? 34 : 38) + 'px ' + ui; c.fillText(fit(nm(m.v.opp), R - L - 48 - sw - 24), L + 48, cy);
    if (compact) { /* faza majhno za imenom */ } else { c.fillStyle = t3; c.font = '400 27px ' + ui; c.fillText(m.lab, L + 48, cy + 34); }
  });
  if (!x.ms.length) { c.fillStyle = t3; c.font = '400 36px ' + ui; c.fillText('Ni odigranih tekem', L, top + 40); }
  c.fillStyle = t3; c.font = '400 28px ' + ui; c.textAlign = 'left'; c.fillText(location.host + location.pathname.replace(/index\.html$/, '').replace(/\/$/, ''), L, H - 96);
}

function vResult() {
  const { tid, id } = S.route, x = resultData(tid, id);
  if (!x) return `<a class="mut sm" href="#/">← Domov</a>${empty('Rezultat ni najden', 'Turnir ali par v tej kategoriji ne obstaja. Preveri povezavo ali osveži podatke.')}`;
  const can = !!navigator.share;
  return `<a class="mut sm" href="${id === S.me ? '#/profil' : href('pair', id)}">← ${esc(x.name)}</a>
  <h1 style="margin-top:10px">Rezultat turnirja</h1><p class="mut" style="margin:6px 0 18px">${esc(x.league)} · ${esc(x.round)} · ${esc(x.date)}</p>
  <div class="split"><div><canvas id="sharecv" class="sharecv" aria-label="Slika rezultata za deljenje"></canvas></div>
  <div><div class="card"><div class="sec-h" style="margin-bottom:10px"><h2 style="font-size:16px">Deli</h2></div><p class="mut sm">Pošlji sliko ali povezavo. Povezava vedno pokaže trenutne podatke turnirja.</p>
  <div class="btnrow">${can ? '<button class="btn pri" data-act="share">Deli</button>' : ''}<button class="btn ${can ? '' : 'pri'}" data-act="dl">Prenesi sliko</button><button class="btn" data-act="copy">Kopiraj povezavo</button></div><p class="xs mut3" id="shmsg" style="margin-top:10px" role="status"></p></div></div></div>`;
}

/* ---------- namestitev aplikacije (Chromov lastni pogovor) ---------- */
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (S.route.v === 'profile') render(); });
addEventListener('appinstalled', () => { installEvt = null; render(); });
const isStandalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
async function installApp() {
  if (!installEvt) return; const ev = installEvt; installEvt = null;
  try { ev.prompt(); await ev.userChoice; } catch (e) { }
  render();
}
/* povabilo k namestitvi ob pravem trenutku: po izbiri para (ob obvestilih) in ob tretjem obisku; po "Ne zdaj" mesec dni miruje */
const visits = (() => { try { if (!sessionStorage.getItem('ludus_sess')) { sessionStorage.setItem('ludus_sess', '1'); store.set('ludus_visits', String((+store.get('ludus_visits') || 0) + 1)); } } catch (e) { } return +store.get('ludus_visits') || 0; })();
function installAsk(why) {
  if (isStandalone() || Date.now() - (+store.get('ludus_inst_off') || 0) < 30 * 864e5) return '';
  const ua = navigator.userAgent, ios = /iphone|ipad|ipod/i.test(ua), inApp = /FBAN|FBAV|Instagram|Line\/|Messenger|TikTok/i.test(ua);
  const later = '<button class="btn" data-act="instlater">Ne zdaj</button>';
  let t, p, b;
  if (inApp) { t = 'Odpri v brskalniku'; p = 'Za namestitev odpri to povezavo v Chromu ali Safariju.'; b = ''; }
  else if (ios) { t = why === 'pair' ? 'Za obvestila dodaj aplikacijo na začetni zaslon' : 'Dodaj aplikacijo na začetni zaslon'; p = '1. V Safariju tapni <b>Deli</b> (kvadrat s puščico).<br>2. Izberi <b>Dodaj na začetni zaslon</b>.<br>3. Odpri LUDUS Scores od tam' + (why === 'pair' ? ' in vklopi obvestila.' : '.'); b = ''; }
  else if (installEvt) { t = 'Namesti aplikacijo'; p = 'Odpre se celozaslonsko, ima svojo ikono in hitreje naloži rezultate.'; b = '<button class="btn pri" data-act="install">Namesti</button>'; }
  else return '';
  return `<section class="card invite"><span class="eyebrow">Aplikacija</span><div class="inv-t">${t}</div><p class="mut sm" style="margin-top:6px">${p}</p><div class="btnrow">${b}${later}</div></section>`;
}
function installCard() {
  const ua = navigator.userAgent, ios = /iphone|ipad|ipod/i.test(ua), inApp = /FBAN|FBAV|Instagram|Line\/|Messenger|TikTok/i.test(ua);
  let body;
  if (isStandalone()) body = '<p class="mut sm">Aplikacija je nameščena. Rezultati so na domačem zaslonu en dotik stran.</p>';
  else if (installEvt) body = '<p class="mut sm">Aplikacija se odpre celozaslonsko, ima svojo ikono na domačem zaslonu in hitreje naloži rezultate.</p><div class="btnrow"><button class="btn pri" data-act="install">Namesti aplikacijo</button></div>';
  else if (inApp) body = '<p class="mut sm">Namestitev ne deluje v tej aplikaciji. Odpri povezavo v Chromu ali Safariju in poskusi znova.</p>';
  else if (ios) body = '<p class="mut sm">Na iPhonu odpri stran v Safariju, tapni gumb <b>Deli</b> (kvadrat s puščico) in izberi <b>Dodaj na začetni zaslon</b>.</p>';
  else body = '<p class="mut sm">Odpri meni brskalnika (⋮) in izberi <b>Namesti aplikacijo</b>. Če te možnosti ni, uporabi Chrome.</p>';
  return `<div class="sec"><div class="sec-h"><h2>Namesti aplikacijo</h2></div><div class="card">${body}</div></div>`;
}

/* ---------- obvestila (Web Push): naprava se prijavi pri Workerju, ta pošlje obvestilo, ko je par na vrsti ---------- */
const PUSH_URL = (CFG.API_ENDPOINT || '').replace(/\/sheets$/, '/push');
const pushOK = () => !!(CFG.PUSH_PUBLIC && PUSH_URL && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && location.protocol !== 'file:');
/* Obvestila se vklapljajo posebej za moške in za ženske (naprava ima lahko vklopljene eno, obe ali nobene kategorije). */
const pushFlags = () => { try { const o = JSON.parse(store.get('ludus_push_sx')); return { M: !!o.M, Z: !!o.Z }; } catch (e) { return { M: false, Z: false }; } };
const pushFlagsSet = o => store.set('ludus_push_sx', JSON.stringify(o));
const sxOn = x => !!(S.pm.sub && pushFlags()[x]);
const pushIds = () => ['M', 'Z'].filter(x => pushFlags()[x]).flatMap(x => [store.get(meKey(x)), ...loadFol(x)].filter(Boolean).map(id => x + ':' + id));
const pushMe = () => ['M', 'Z'].filter(x => pushFlags()[x]).flatMap(x => { const id = store.get(meKey(x)); return id ? [x + ':' + id] : []; });
const pushSig = () => pushIds().join() + '|' + pushMe().join();
const urlB64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
S.pm = { sub: false, busy: false, msg: '', sig: '', fresh: '' };
async function pushPost(path, sub) {
  const r = await fetch(PUSH_URL + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sub, ids: pushIds(), me: pushMe() }), signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Strežnik je vrnil napako ' + r.status); return j;
}
const tmo = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);
const swReady = () => tmo(navigator.serviceWorker.ready, 6000, 'Aplikacija še ni pripravljena za obvestila. Zapri stran, jo odpri znova in poskusi še enkrat.');
async function pushSub() { try { return await (await swReady()).pushManager.getSubscription(); } catch (e) { return null; } }
async function pushState() {
  if (!pushOK()) return; const s = await pushSub(); S.pm.sub = !!s && Notification.permission === 'granted';
  if (S.pm.sub && !store.get('ludus_push_sx')) pushFlagsSet({ M: true, Z: true }); /* naprave, vklopljene pred ločitvijo, ostanejo vklopljene za obe kategoriji; uporabnik ju lahko izklopi posebej */
  S.pm.sig = S.pm.sub ? store.get('ludus_push_sig') || '' : ''; render();
}
function pushSync() { /* ob spremembi izbranih parov javi strežniku nov seznam */
  if (!S.pm.sub || S.pm.busy) return; const sig = pushSig(); if (sig === S.pm.sig) return; S.pm.sig = sig;
  pushSub().then(s => s && pushPost('/sub', s.toJSON()).then(() => store.set('ludus_push_sig', sig))).catch(() => { S.pm.sig = ''; });
}
async function pushSetSex(x, on) {
  S.pm.busy = true; S.pm.msg = 'Obdelujem …'; render(); let made = null; const before = pushFlags();
  try {
    let s = await pushSub();
    if (on) {
      if (!s) {
        if (Notification.permission === 'denied') throw new Error('Obvestila so za to stran blokirana. Tapni ključavnico ali ikono ob naslovu strani, izberi Obvestila: Dovoli, in poskusi znova.');
        S.pm.msg = 'Dovoli obvestila v oknu brskalnika. Če okna ne vidiš, poglej ikono zvonca ali ključavnice ob naslovu strani.'; render();
        if (await Notification.requestPermission() !== 'granted') throw new Error('Obvestila niso dovoljena. Za vklop tapni ključavnico ob naslovu strani, izberi Obvestila: Dovoli, in poskusi znova.');
        S.pm.msg = 'Prijavljam napravo …'; render();
        s = made = await tmo((await swReady()).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(CFG.PUSH_PUBLIC) }), 20000, 'Brskalnik ni odgovoril. Preveri povezavo in poskusi znova.');
      }
      pushFlagsSet({ ...before, [x]: true }); await pushPost('/sub', s.toJSON()); made = null;
      S.pm.sub = true; S.pm.fresh = x; S.pm.sig = pushSig(); store.set('ludus_push_sig', S.pm.sig); S.pm.msg = (x === 'Z' ? 'Obvestila za ženske' : 'Obvestila za moške') + ' so vklopljena.';
    } else {
      const f = { ...before, [x]: false }; pushFlagsSet(f);
      if (s && !f.M && !f.Z) { await pushPost('/unsub', s.toJSON()).catch(() => { }); await s.unsubscribe(); S.pm.sub = false; S.pm.sig = ''; store.del('ludus_push_sig'); }
      else if (s) { await pushPost('/sub', s.toJSON()); S.pm.sig = pushSig(); store.set('ludus_push_sig', S.pm.sig); }
      S.pm.fresh = ''; S.pm.msg = (x === 'Z' ? 'Obvestila za ženske' : 'Obvestila za moške') + ' so izklopljena.';
    }
  } catch (e) { pushFlagsSet(before); if (made) made.unsubscribe().catch(() => { }); S.pm.msg = 'Napaka: ' + (e.name && e.name !== 'Error' ? e.name + ', ' : '') + (e.message || 'ni uspelo'); }
  S.pm.busy = false; render();
}
async function pushTest() {
  S.pm.busy = true; S.pm.msg = ''; render();
  try { const s = await pushSub(); if (!s) throw new Error('Obvestila niso vklopljena.'); await pushPost('/test', s.toJSON()); S.pm.msg = 'Poslano. Obvestilo mora priti v nekaj sekundah.'; }
  catch (e) { S.pm.msg = e.message || 'Ni uspelo.'; }
  S.pm.busy = false; render();
}
/* po izbiri para: povabilo za obvestila te kategorije (brskalnik dovoli obvestila samo ob dotiku, zato gumb). Ob zamenjavi para ali kategorije se vpraša znova, če obvestila za to kategorijo niso vklopljena. */
function pushAsk() {
  if (!pushOK() || !S.me) return '';
  const cat = S.sex === 'Z' ? 'ženske' : 'moške', msg = S.pm.msg ? `<p class="sm" role="status" style="margin-top:10px">${esc(S.pm.msg)}</p>` : '';
  if (S.pm.fresh === S.sex && sxOn(S.sex)) return `<section class="card invite"><div class="inv-t">✓ Obvestila za ${cat} so vklopljena</div><p class="mut sm" style="margin-top:6px">Sporočili ti bomo, ko je ${esc(nm(S.me))} kmalu na vrsti. Ob zamenjavi para se nastavi sama.</p></section>`;
  if (sxOn(S.sex) || Notification.permission === 'denied' || store.get('ludus_push_ask_off') === S.sex + ':' + S.me) return '';
  return `<section class="card invite"><span class="eyebrow">Obvestila · ${cat}</span><div class="inv-t">Naj te obvestimo, ko si na vrsti?</div><p class="mut sm" style="margin-top:6px">Dobiš sporočilo na telefon, ko je ${esc(nm(S.me))} kmalu na vrsti in ko je čas za igrišče. Brskalnik te bo vprašal za dovoljenje.</p><div class="btnrow"><button class="btn pri" data-act="pushsx" data-sx="${S.sex}" data-on="1" ${S.pm.busy ? 'disabled' : ''}>Vklopi obvestila</button><button class="btn" data-act="pushlater" ${S.pm.busy ? 'disabled' : ''}>Ne zdaj</button></div>${msg}</section>`;
}
function pushCard() {
  const ua = navigator.userAgent, ios = /iphone|ipad|ipod/i.test(ua); let body;
  if (!pushOK()) body = ios && !isStandalone() ? '<p class="mut sm">Na iPhonu obvestila delujejo, ko je aplikacija dodana na začetni zaslon (glej Namesti aplikacijo). Odpri jo od tam in vklopi obvestila.</p>' : CFG.PUSH_PUBLIC ? '<p class="mut sm">Ta brskalnik obvestil ne podpira.</p>' : '';
  else {
    const m = S.pm.msg ? `<p class="sm" role="status" style="margin-top:10px">${esc(S.pm.msg)}</p>` : '';
    const row = (x, label) => {
      const on = sxOn(x), id = store.get(meKey(x)), n = new Set([id, ...loadFol(x)].filter(Boolean)).size;
      return `<div class="row" style="align-items:center"><div><div style="font-weight:600">${label}</div><div class="xs mut3">${on ? 'Vklopljena' : 'Izklopljena'}${n ? ' · ' + n + ' ' + pl(n, 'par', 'para', 'pari', 'parov') : ' · najprej izberi par'}</div></div><button class="btn ${on ? '' : 'pri'}" data-act="pushsx" data-sx="${x}" data-on="${on ? '' : '1'}" ${S.pm.busy ? 'disabled' : ''}>${on ? 'Izklopi' : 'Vklopi'}</button></div>`;
    };
    body = `<p class="mut sm">Sporočimo ti, ko je tvoj par ali spremljani par kmalu na vrsti in ko je čas za igrišče. Za moške in ženske jih vklopiš posebej.</p>${row('M', 'Moški')}${row('Z', 'Ženske')}${S.pm.sub ? `<div class="btnrow"><button class="btn" data-act="pushtest" ${S.pm.busy ? 'disabled' : ''}>Testno obvestilo</button></div>` : ''}${m}`;
  }
  return body ? `<div class="sec"><div class="sec-h"><h2>Obvestila</h2></div><div class="card">${body}</div></div>` : '';
}

/* ---------- pogled: profil (moj par) ---------- */
function meList(q) {
  const t = norm(q).split(' ').filter(Boolean), r = t.length ? D.pairs.filter(p => t.every(x => norm(p.name).includes(x))) : D.pairs.slice().sort((a, b) => a.name.localeCompare(b.name, 'sl'));
  return r.length ? r.slice(0, 12).map(p => `<button class="sug" data-fav="${esc(p.id)}"><span><b>${esc(p.name)}</b></span><span class="pill">${esc(lgName(curLeague(p.id) || '?'))}</span></button>`).join('') : empty('Ni zadetkov', 'Poskusi z drugim vnosom.');
}
function vProfile() {
  const me = S.me && P(S.me) ? S.me : null, cat = S.sex === 'Z' ? 'Ženske' : 'Moški';
  if (!me) return `<h1>Profil</h1><p class="mut" style="margin:6px 0 18px">Izberi svoj par (${cat}). Tu boš imel vedno pri roki svoj naslednji turnir, formo in rezultate za deljenje.</p>
  <input class="inp" data-q="me" placeholder="Vnesi ime para …" autocomplete="off" aria-label="Izbira para" value="${esc(S.pq)}"><div class="sugs" id="sugs">${meList(S.pq)}</div>${pushCard()}${installCard()}`;
  let h = vPair(me, true);
  const fol = S.fol.filter(x => x !== me && P(x));
  h += `<div class="sec"><div class="sec-h"><h2>Spremljani pari</h2><button class="btn" data-act="addfol">Dodaj par</button></div><div class="card">${fol.length ? fol.map(x => `<div class="row"><div><div style="font-weight:600">${pairBtn(x)}</div><div class="xs mut3">${esc(lgName(curLeague(x) || '?'))}</div></div><button class="btn" data-unfollow="${esc(x)}">Odstrani</button></div>`).join('') : '<p class="mut sm">Dodaj prijatelje ali nasprotnike, njihove tekme boš videl v načinu Moj par.</p>'}</div></div>`;
  h += pushCard() + installCard();
  return h;
}

/* ---------- način "Moj par": glavni par + spremljani pari ---------- */
const saveFol = () => store.set(folKey(S.sex), JSON.stringify(S.fol));
function focusT(id) {
  const today = todayISO(), mine = D.tournaments.filter(t => t.groups.some(g => g.ids.includes(id)));
  return mine.find(t => t.date === today) || mine.filter(t => t.date > today).sort((a, b) => a.date < b.date ? -1 : 1)[0] || mine[mine.length - 1] || null;
}
function modeBar() {
  const mine = S.mode === 'mine';
  return `<div class="seg modebar" role="group" aria-label="Način prikaza"><button aria-pressed="${mine}" data-mode="mine">Moj par</button><button aria-pressed="${!mine}" data-mode="all">Vsi turnirji</button></div>`;
}
function folList(q) {
  const t = norm(q).split(' ').filter(Boolean), base = t.length ? D.pairs.filter(p => t.every(x => norm(p.name).includes(x))) : D.pairs.slice().sort((a, b) => a.name.localeCompare(b.name, 'sl')), r = base.filter(p => p.id !== S.me);
  return r.length ? r.slice(0, 12).map(p => `<button class="sug" data-follow="${esc(p.id)}"><span><b>${esc(p.name)}</b></span><span class="pill">${S.fol.includes(p.id) ? '✓ spremljam' : esc(lgName(curLeague(p.id) || '?'))}</span></button>`).join('') : empty('Ni zadetkov', 'Poskusi z drugim vnosom.');
}
function pairCard(id) {
  const today = todayISO(), main = id === S.me, e = eloOf(id), t = focusT(id);
  const head = `<div class="pc-h"><div><div class="eyebrow">${main ? 'Moj par' : 'Spremljam'}</div><h2 style="font-size:20px"><button class="lnkb" data-go="par/${esc(id)}">${esc(nm(id))}</button></h2></div><div style="text-align:right"><span class="pill ac">${esc(lgName(curLeague(id) || '?'))}</span>${e ? `<div class="xs mut3" style="margin-top:6px">Moč ${Math.round(e.now)}</div>` : ''}</div></div>`;
  if (!t) return `<section class="card">${head}<p class="mut sm">Za ta par še ni turnirja.</p></section>`;
  const ord = { g: 0, x: 1, o: 2, p: 3 }, tm = m => minutes(m.time) ?? 9999;
  const ms = tourMatches(t).filter(m => m.a === id || m.b === id).sort((a, b) => ord[a.kind] - ord[b.kind] || tm(a) - tm(b) || a.order - b.order);
  const g = t.groups.find(x => x.ids.includes(id)), rows = standings(t, g.grp), any = rows.some(r => r.n), pos = rows.findIndex(r => r.id === id) + 1, r = t.results[id];
  const when = t.date === today ? 'Danes' : t.date > today ? 'Naslednji turnir' : 'Zadnji turnir';
  const status = r ? `<span class="pill ${r.move === 'up' ? 'win' : r.move === 'down' ? 'lose' : ''}">${r.rank}. mesto${r.move === 'up' ? ' ▲ napreduje' : r.move === 'down' ? ' ▼ izpada' : ''}</span>` : any ? `<span class="pill">${pos}. v skupini ${g.grp}</span>` : '';
  const played = ms.some(m => m.status === 'played'), open = ms.filter(m => m.status !== 'played').sort((a, b) => tm(a) - tm(b)), nextId = t.date === today && open.length ? open[0].id : null;
  /* drugo skupino pokažemo zraven; namig o križnem boju samo dokler imena še niso znana */
  const og = t.groups.find(x => x.grp !== g.grp), openAttr = !t.played && any ? ' open' : '';
  const grpDone = gp => { const gm = tourMatches(t).filter(m => m.kind === 'g' && m.grp === gp); return gm.length > 0 && gm.every(m => m.status === 'played'); };
  const grpBlock = gp => { const gm = tourMatches(t).filter(m => m.kind === 'g' && m.grp === gp).sort((p, q) => tm(p) - tm(q) || p.order - q.order), done = gm.filter(m => m.status === 'played').length; return groupTable(t, gp) + `<details class="more sub"><summary>Tekme skupine ${gp} (${done} od ${gm.length} odigranih)</summary>${gm.length ? `<div class="mlist" style="margin-top:8px">${gm.map(m => matchCard(m, today, false)).join('')}</div>` : '<p class="mut sm">Tekme še niso objavljene.</p>'}</details>`; };
  let hint = '';
  if (!t.played && any && !r && !ms.some(m => m.kind === 'x') && (t.pending || []).length) {
    const slot = g.grp + pos, sides = lab => { const x = /^\((\w)(\d)\):\((\w)(\d)\)$/.exec(lab); return x ? [[x[1], +x[2]], [x[3], +x[4]]] : null; };
    const cr = t.pending.map(p => ({ p, s: sides(p.lab) })).find(c => c.s && c.s.some(z => z[0] + z[1] === slot));
    const mine = grpDone(g.grp), other = og && grpDone(og.grp), hold = mine && !other ? ` Tvoja skupina je končana, nasprotnik bo znan, ko se konča skupina ${og.grp}.` : '';
    if (cr) { const opp = cr.s.find(z => z[0] + z[1] !== slot); hint = `<div class="hint"><b>${mine ? 'Končal si kot' : 'Če končaš kot'} ${pos}. v skupini ${g.grp}</b>: križni boj ${esc(cr.p.lab)}${cr.p.time ? ' ob ' + esc(cr.p.time) : ''} proti ${opp[1]}. iz skupine ${opp[0]}.${hold}${mine ? '' : ' Položaj se lahko še spremeni.'}</div>`; }
    else hint = `<div class="hint">Po trenutnem položaju (${pos}. v skupini ${g.grp}) ne igraš križnega boja, ampak tekmo za mesta. Nasprotnik bo znan po koncu skupin.</div>`;
  }
  return `<section class="card">${head}<div class="pc-meta"><span class="mut sm">${when} · ${fdLong(t.date)} · ${esc(lgName(t.lg))}</span>${status}</div>
   ${ms.length ? `<div class="mlist" style="margin-top:12px">${ms.map(m => matchCard(m, today, m.id === nextId, id)).join('')}</div>` : '<p class="mut sm" style="margin-top:10px">Razpored tekem še ni objavljen.</p>'}
   ${hint}
   <details class="more"${openAttr}><summary>Skupina ${g.grp} (tvoja)</summary>${grpBlock(g.grp)}</details>
   ${og ? `<details class="more"${openAttr}><summary>Skupina ${og.grp} (možni nasprotniki)</summary>${grpBlock(og.grp)}</details>` : ''}
   <div class="btnrow">${played ? `<a class="btn" href="${resHref(t.id, id)}">Deli rezultat</a>` : ''}${main ? '' : `<a class="btn" href="${href('pair', id)}">Celoten profil</a>`}</div></section>`;
}
/* velika kartica: kdaj in kje igram naslednjič (odgovor na "kdaj igram?") */
function nextCard(id) {
  const t = focusT(id); if (!t) return '';
  const today = todayISO(), tm = m => minutes(m.time) ?? 9999;
  const m = tourMatches(t).filter(x => (x.a === id || x.b === id) && x.status !== 'played').sort((a, b) => tm(a) - tm(b) || a.order - b.order)[0];
  if (!m) return '';
  const opp = m.a === id ? m.b : m.a, n = new Date(), mm = minutes(m.time), mins = t.date === today && mm != null ? mm - (n.getHours() * 60 + n.getMinutes()) : null;
  const kind = m.kind === 'g' ? `Skupina ${m.grp}` : m.kind === 'x' ? 'Križni boj' : m.kind === 'o' ? 'Obstanek' : (m.lab ? m.lab.replace(/^za/i, 'Za') : 'Tekma za mesto');
  const eta = t.date !== today ? '' : mins == null ? 'danes' : mins > 60 ? `čez ${Math.floor(mins / 60)} h ${mins % 60} min` : mins > 0 ? `čez ${mins} min` : 'po razporedu že na vrsti';
  const head = t.date === today ? 'Naslednja tekma · danes' : `Naslednji turnir · ${fdLong(t.date)}`;
  return `<section class="card nextm"><div class="eyebrow">${head}</div><div class="nm-row"><div class="nm-time"><b>${esc(m.time || '–')}</b>${eta ? `<span>${eta}</span>` : ''}</div><div class="nm-body"><div class="nm-opp">proti <b>${esc(nm(opp))}</b></div><div class="nm-meta">${esc(kind)}${m.court ? ' · Igrišče ' + esc(m.court) : ''}</div></div></div></section>`;
}
function meInvite() {
  if (store.get('ludus_invite_off')) return '';
  return `<section class="card invite"><div class="sec-h" style="margin:0"><div><span class="eyebrow">Igraš v ligi?</span><div class="inv-t">Izberi svoj par in vidi samo svoje tekme</div></div><button class="ibtn x" data-act="invoff" aria-label="Skrij predlog" title="Skrij">×</button></div><input class="inp" data-q="me" data-blank="1" placeholder="Vnesi priimek …" autocomplete="off" aria-label="Izbira para" value="${esc(S.pq)}"><div class="sugs" id="sugs">${S.pq ? meList(S.pq) : ''}</div></section>`;
}
function vMine() {
  const fol = S.fol.filter(id => id !== S.me && P(id)), shown = [S.me, ...fol.filter(id => !S.off.has(id))];
  const chips = `<div class="chips pchips" role="group" aria-label="Spremljani pari"><span class="chip pc me on"><button data-go="par/${esc(S.me)}">★ ${esc(nm(S.me))}</button></span>${fol.map(id => `<span class="chip pc ${S.off.has(id) ? '' : 'on'}"><button data-folsel="${esc(id)}" aria-pressed="${!S.off.has(id)}">${esc(nm(id))}</button><button data-unfollow="${esc(id)}" aria-label="Odstrani ${esc(nm(id))}">×</button></span>`).join('')}<button class="chip" data-act="addfol">${S.adding ? 'Zapri' : '+ Dodaj par'}</button></div>`;
  const picker = S.adding ? `<div class="card flat" style="margin-top:12px"><input class="inp" data-q="fol" placeholder="Vnesi ime para …" autocomplete="off" aria-label="Dodaj par za spremljanje" value="${esc(S.fq)}"><div class="sugs" id="sugs">${folList(S.fq)}</div></div>` : '';
  return `${modeBar()}<h1>Moji pari</h1><p class="mut" style="margin:6px 0 0">${S.sex === 'Z' ? 'Ženske' : 'Moški'} · glavni par in spremljani prijatelji</p>${chips}${picker}${pushAsk() || installAsk('pair')}${nextCard(S.me)}<div class="pgrid ${shown.length > 1 ? 'two' : ''}" style="margin-top:20px">${shown.map(pairCard).join('')}</div>`;
}
function vHome() {
  const has = S.me && P(S.me);
  if (has && S.mode === 'mine') return vMine();
  return (has ? modeBar() : meInvite()) + (visits >= 3 && (has || store.get('ludus_invite_off')) ? installAsk('visits') : '') + vHomeAll();
}

/* ---------- pogled: pari ---------- */
function searchList(q) {
  const t = norm(q).split(' ').filter(Boolean), r = t.length ? D.pairs.filter(p => t.every(x => norm(p.name).includes(x))) : D.pairs.slice().sort((a, b) => (eloOf(b.id)?.now || 0) - (eloOf(a.id)?.now || 0));
  return r.length ? r.slice(0, 12).map(p => `<button class="sug" data-go="par/${esc(p.id)}"><span><b>${esc(p.name)}</b></span><span class="pill">${esc(lgName(curLeague(p.id) || '?'))}</span></button>`).join('') : empty('Ni zadetkov', 'Poskusi z drugim vnosom.');
}
function vPairs() {
  return `<h1>Iskanje</h1><p class="mut" style="margin:6px 0 18px">Poišči katerikoli par in odpri njegov profil, statistiko in moč.</p>
  <input class="inp" id="q" data-q="pairs" placeholder="Vnesi priimek …" autocomplete="off" aria-label="Iskanje parov" value="${esc(S.eq)}"><div class="sugs" id="sugs">${searchList(S.eq)}</div>`;
}

/* ---------- pogled: profil para ---------- */
function eloCard(id, vs) {
  const e = eloOf(id); if (!e) return '';
  const now = Math.round(e.now), d = now - Math.round(e.start), v = vs && eloOf(vs);
  return `<div class="card"><p class="sm"><b>${now}</b> točk moči · <span style="color:${eC(d)};font-weight:700">${sg(d)}</span> <span class="mut">od začetka (${Math.round(e.start)})</span></p>
  ${v ? `<p class="sm" style="margin-top:8px">Razlika glede na ${esc(nm(vs))}: <b style="color:${eC(now - Math.round(v.now))}">${sg(now - Math.round(v.now))}</b></p>` : ''}
  ${e.games && e.hist.length > 1 ? '<div class="cv" style="height:110px;margin-top:10px"><canvas id="eloc"></canvas></div>' : '<p class="mut sm" style="margin-top:10px">Par še nima odigranih tekem, prikazane so začetne točke.</p>'}
  <p class="xs mut3" style="margin-top:8px">Točke moči se računajo iz odigranih tekem in se ob napredovanju ali izpadu ne ponastavijo. <a href="#/elo" style="color:var(--ac-text)">Kako se računa?</a></p></div>`;
}
function setsTable(id) {
  const s = stats(id);
  return `<table class="tbl"><thead><tr><th>Set</th><th class="r">Dobljeni</th><th class="r">Pov. točke</th><th class="r">Pov. razlika</th></tr></thead><tbody>${s.ps.map((p, i) => `<tr><td>${i == 2 ? '3. (odločilni)' : i + 1 + '.'}</td><td class="r">${F(pc(p.w, p.n))} <span class="mut3 xs">(${p.w}/${p.n})</span></td><td class="r">${p.n ? (p.pf / p.n).toFixed(1) : '–'}</td><td class="r">${p.n ? (p.d / p.n > 0 ? '+' : '') + (p.d / p.n).toFixed(1) : '–'}</td></tr>`).join('')}</tbody></table>`;
}
function rowM(v, id) {
  return `<div class="row"><div><div style="font-weight:600">${pairBtn(v.opp)}</div><div class="xs mut3">${sc(v)} · ${fd(v.m.date)} · ${esc(lgName(v.m.league))}</div></div><span class="pill ${v.draw ? 'blue' : v.win ? 'win' : 'lose'}">${v.draw ? 'Neodločeno' : v.win ? 'Zmaga' : 'Poraz'} ${v.sets.filter(s => s[0] > s[1]).length}:${v.sets.filter(s => s[0] < s[1]).length}</span></div>`;
}
function predCard(a, b, pr) {
  if (!pr) return `<div class="card">${empty('Premalo podatkov', 'Za zanesljivo napoved sta potrebni vsaj 3 odigrani tekmi vsakega para.')}</div>`;
  return `<div class="card"><div class="vs"><div><div class="big">${pr.p} %</div><div class="sm">${esc(nm(a))}</div></div><span class="mut">:</span><div><div class="big" style="color:var(--tx)">${100 - pr.p} %</div><div class="sm">${esc(nm(b))}</div></div></div>
  <div class="bar" style="margin-top:14px"><i style="width:${pr.p}%"></i></div><p style="margin-top:12px">${esc(pr.why)}</p><p class="xs mut3" style="margin-top:8px">Napoved temelji na točkah moči obeh parov in je informativne narave (osnova: ${pr.basis}+ tekem). Ni zagotovljen izid.</p></div>`;
}
/* forma po turnirjih: uvrstitve zadnjih 5 zaključenih turnirjev, od starejšega do novejšega */
function formTour(id) {
  const ts = D.tournaments.filter(t => t.results[id]).slice(-5);
  if (!ts.length) return '<p class="mut sm">Par še nima zaključenega turnirja.</p>';
  const short = t => { const [n, g] = String(t.lg).split('.'); return g ? n + '.' + g : n + '. liga'; };
  return `<div class="ft" role="list">${ts.map((t, i) => { const r = t.results[id]; return `<div class="tf ${r.move}${i === ts.length - 1 ? ' last' : ''}" role="listitem"><b>${r.rank}.</b><span class="ar">${r.move === 'up' ? '▲' : r.move === 'down' ? '▼' : ''}</span><small>${ld(t.date).getDate()}. ${ld(t.date).getMonth() + 1}.</small><small>${esc(short(t))}</small></div>`; }).join('')}</div><p class="xs mut3" style="margin-top:10px">Uvrstitve od starejšega do novejšega turnirja. ▲ napredovanje, ▼ izpad.</p>`;
}
/* kocka: trenutna liga + koliko lig je par splezal (▲) ali padel (▼) od prve lige, v kateri se je pojavil */
function ligeTile(id) {
  const first = D.tournaments.map(t => t.groups.find(g => g.ids.includes(id))).find(Boolean), cur = curLeague(id);
  if (!first || !cur) return stat('Liga', '–');
  const d = parseInt(first.league) - parseInt(cur), cls = d > 0 ? 'up' : d < 0 ? 'down' : 'same';
  const txt = d > 0 ? `▲ ${d} ${pl(d, 'liga', 'ligi', 'lige', 'lig')} od začetka` : d < 0 ? `▼ ${-d} ${pl(-d, 'liga', 'ligi', 'lige', 'lig')} od začetka` : 'enaka liga od začetka';
  return `<div class="stat lgt"><b>${esc(lgName(cur))}</b><span class="dl ${cls}">${txt}</span></div>`;
}
function vPair(idArg, own, mid) {
  const id = idArg || S.route.id; if (!P(id)) return empty('Par ni najden', '<a class="lnk" href="#/pari">Nazaj na iskanje</a>');
  const s = stats(id), me = S.me && P(S.me) ? S.me : null, isMe = id === me, f = S.fl;
  const lgs = [...new Set(D.matches.filter(m => m.a === id || m.b === id).map(m => m.league))], opps = [...new Set(s.ms.map(v => v.opp))];
  const ok = v => (!f.lg || v.m.league === f.lg) && (!f.op || v.opp === f.op) && (!f.res || (f.res === 'w') === v.win);
  const nx = D.tournaments.filter(t => !t.played && t.groups.some(g => g.ids.includes(id))).sort((a, b) => a.date < b.date ? -1 : 1)[0];
  const nxM = nx ? D.matches.filter(m => m.tid === nx.id && (m.a === id || m.b === id)).sort((a, b) => a.order - b.order) : [];
  const ts = D.tournaments.filter(t => D.matches.some(m => m.tid === t.id && m.status === 'played' && (m.a === id || m.b === id))).reverse(), c = s.c;
  const cat = S.sex === 'Z' ? 'Ženske' : 'Moški';
  let h = own ? `<div class="phead"><div><span class="pill ac">${esc(lgName(curLeague(id) || '?'))}</span><h1>${esc(nm(id))}</h1><p class="xs mut3" style="margin-top:6px">Profil · ${cat}</p></div><div class="btnrow" style="margin-top:0"><button class="btn" data-act="unme">Zamenjaj par</button></div></div>` : `<a class="mut sm" href="#/pari">← Vsi pari</a><div class="phead" style="margin-top:10px"><div><span class="pill ac">${esc(lgName(curLeague(id) || '?'))}</span><h1>${esc(nm(id))}</h1></div>
    <div class="btnrow" style="margin-top:0"><button class="btn ${isMe ? 'pri' : ''}" data-fav="${esc(id)}">${ic('star')}${isMe ? 'Moj par' : 'Nastavi kot moj par'}</button>${!isMe && me ? `<button class="btn" data-follow="${esc(id)}">${S.fol.includes(id) ? 'Ne spremljaj več' : 'Spremljaj'}</button>` : ''}${!isMe && me ? `<button class="btn" data-compare="${esc(id)}">${ic('scale')}Primerjaj s svojim parom</button>` : ''}</div></div>`;
  h += `<div class="grid g6" style="margin-top:20px">${stat('Tekme', s.n)}${stat('Zmage', s.w)}${stat('Porazi', s.l)}${stat('Zmag', F(s.pct))}${ligeTile(id)}${stat('Moč (ocena)', eloOf(id) ? Math.round(eloOf(id).now) : '–')}</div>`;
  h += `<div class="split sec"><div><div class="sec-h"><h2>Naslednji turnir</h2></div><div class="card">${nx ? `<div class="eyebrow">${fd(nx.date)} · ${esc(lgName(nx.lg))}</div>${nxM.length ? nxM.map(m => `<div class="row"><div>proti <b>${pairBtn(m.a === id ? m.b : m.a)}</b></div><span class="pill">${esc(m.time || '–')}${m.court ? ' · igr. ' + esc(m.court) : ''}</span></div>`).join('') : '<p class="mut sm" style="margin-top:8px">Razpored tekem še ni objavljen.</p>'}` : '<p class="mut">Naslednji turnir še ni objavljen.</p>'}</div></div>
   <div><div class="sec-h"><h2>Zadnji turnirji</h2></div><div class="card">${formTour(id)}</div></div></div>`;
  h += `<div class="sec"><div class="sec-h"><h2>Tekme</h2>${own && ts[0] ? `<a class="btn pri sm" href="${resHref(ts[0].id, id)}">Deli zadnji turnir</a>` : ''}</div><div class="flt"><select data-fl="lg" aria-label="Liga"><option value="">Vse lige</option>${lgs.map(l => `<option value="${esc(l)}" ${f.lg === l ? 'selected' : ''}>${esc(lgName(l))}</option>`).join('')}</select><select data-fl="op" aria-label="Nasprotnik"><option value="">Vsi nasprotniki</option>${opps.map(o => `<option value="${esc(o)}" ${f.op === o ? 'selected' : ''}>${esc(nm(o))}</option>`).join('')}</select><select data-fl="res" aria-label="Izid"><option value="">Zmage in porazi</option><option value="w" ${f.res === 'w' ? 'selected' : ''}>Samo zmage</option><option value="l" ${f.res === 'l' ? 'selected' : ''}>Samo porazi</option></select></div>
   <div class="card">${ts.map(t => { const vs = s.ms.filter(v => v.m.tid === t.id && ok(v)), r = t.results[id] || null; if (!vs.length) return ''; return `<details><summary><span>${fd(t.date)} · ${esc(lgName(t.lg))}</span><span class="sm-r"><span class="pill ${r && r.move === 'up' ? 'win' : r && r.move === 'down' ? 'lose' : ''}">${r ? r.rank + '. mesto ' + (r.move === 'up' ? '▲' : r.move === 'down' ? '▼' : '') : 'poteka'}</span><a class="btn sm" href="${resHref(t.id, id)}">Deli</a></span></summary>${vs.map(v => rowM(v, id)).join('')}</details>`; }).join('') || (s.ms.filter(ok).length ? s.ms.filter(ok).slice().reverse().map(v => rowM(v, id)).join('') : empty('Ni tekem', 'Za izbrane filtre ni rezultatov.'))}</div></div>`;
  h += mid || '';
  h += `<div class="sec"><div class="sec-h"><h2>Moč para</h2></div>${eloCard(id, me && !isMe ? me : null)}</div>`;
  h += `<div class="sec"><div class="sec-h"><h2>Po setih in izidi</h2></div><div class="card">${setsTable(id)}<div class="cv" style="height:140px;margin-top:12px"><canvas id="setc"></canvas></div><table class="tbl" style="margin-top:12px"><tbody><tr><td>Zmaga 2:0</td><td class="r">${F(pc(c.w20, s.n))} (${c.w20})</td></tr><tr><td>Zmaga 2:1</td><td class="r">${F(pc(c.w21, s.n))} (${c.w21})</td></tr><tr><td>Poraz 0:2</td><td class="r">${F(pc(c.l02, s.n))} (${c.l02})</td></tr><tr><td>Poraz 1:2</td><td class="r">${F(pc(c.l12, s.n))} (${c.l12})</td></tr><tr><td>Zmaga po izgubljenem 1. setu</td><td class="r">${c.comeW}</td></tr><tr><td>Poraz po dobljenem 1. setu</td><td class="r">${c.lostAfter}</td></tr></tbody></table></div></div>`;
  h += `<div class="sec"><div class="sec-h"><h2>Opažanja</h2></div><div class="card">${patterns(id).map(x => `<p style="margin:6px 0">• ${esc(x)}</p>`).join('')}</div></div>`;
  if (me && !isMe) {
    const H = h2h(me, id);
    h += `<div class="sec"><div class="sec-h"><h2>Medsebojni dvoboji z ${esc(nm(me))}</h2></div><div class="card">${H.n ? `<p>Pomerila sta se <b>${H.n}×</b>: ${esc(nm(me))} ${H.w}, ${esc(nm(id))} ${H.n - H.w}. Zadnje srečanje: ${fd(H.ms[H.n - 1].m.date)}.</p>` + H.ms.slice().reverse().map(v => `<div class="row"><div>${fd(v.m.date)} · ${sc(v)}</div><span class="${v.win ? 'W' : 'L'}">${v.win ? 'ZMAGA' : 'PORAZ'}</span></div>`).join('') : '<p class="mut">Para se v razpoložljivih podatkih še nista pomerila.</p>'}</div></div>
    <div class="sec"><div class="sec-h"><h2>Statistična napoved</h2></div>${predCard(me, id, predict(me, id))}</div>`;
  }
  return h;
}

/* ---------- pogled: primerjava ---------- */
function vCompare() {
  const a = S.ca || (S.me && P(S.me) ? S.me : D.pairs[0].id), b = S.cb || D.pairs.find(p => p.id !== a).id, sa = stats(a), sb = stats(b), H = h2h(a, b);
  const sel = (k, v) => `<select data-cmp="${k}" aria-label="Par ${k.toUpperCase()}">${D.pairs.slice().sort((x, y) => x.name.localeCompare(y.name, 'sl')).map(p => `<option value="${esc(p.id)}" ${p.id === v ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>`;
  const bar = (l, x, y, fx, fy) => { const t = (x || 0) + (y || 0), w = t ? Math.round(100 * (x || 0) / t) : 50; return `<div class="cmp"><div style="text-align:right"><b>${fx}</b></div><div><div class="xs mut3" style="text-align:center;margin-bottom:5px">${l}</div><div class="t"><i style="width:${w}%;background:var(--ac)"></i><i style="width:${100 - w}%;background:var(--blue)"></i></div></div><div><b>${fy}</b></div></div>`; };
  const B = (l, f) => bar(l, f(sa), f(sb), F(f(sa)), F(f(sb)));
  const ups = id => moves(id).filter(x => x === 'up').length, ea = eloOf(a), eb = eloOf(b);
  let h = `<a class="mut sm" href="#/pari">← Iskanje</a><h1 style="margin-top:10px">Primerjava parov</h1><div class="flt" style="margin-top:16px">${sel('a', a)}<span class="mut" style="align-self:center">vs.</span>${sel('b', b)}</div>`;
  if (a === b) return h + empty('Izberi dva različna para');
  h += `<div class="card"><div class="vs" style="margin-bottom:14px"><div><b>${esc(nm(a))}</b><br><span class="pill ac">${esc(lgName(curLeague(a)))}</span></div><span class="mut">VS</span><div><b>${esc(nm(b))}</b><br><span class="pill blue">${esc(lgName(curLeague(b)))}</span></div></div>
   ${bar('Moč', ea && Math.round(ea.now), eb && Math.round(eb.now), ea ? Math.round(ea.now) : '–', eb ? Math.round(eb.now) : '–')}${bar('Odigrane tekme', sa.n, sb.n, sa.n, sb.n)}${bar('Zmage', sa.w, sb.w, sa.w, sb.w)}${B('Odstotek zmag', s => s.pct)}${B('1. set', s => pc(s.ps[0].w, s.ps[0].n))}${B('2. set', s => pc(s.ps[1].w, s.ps[1].n))}${B('3. set', s => pc(s.ps[2].w, s.ps[2].n))}${bar('Forma, zadnjih 5 (Z = zmaga, P = poraz)', sa.form.filter(Boolean).length, sb.form.filter(Boolean).length, formPills(sa.form), formPills(sb.form))}${bar('Napredovanja', ups(a), ups(b), ups(a), ups(b))}</div>`;
  h += `<div class="sec"><div class="sec-h"><h2>Medsebojni dvoboji</h2></div><div class="card">${H.n ? `<p>Pomerila sta se ${H.n}×: ${H.w} : ${H.n - H.w}. Zadnje srečanje: ${fd(H.ms[H.n - 1].m.date)}.</p>` + H.ms.map(v => `<div class="row"><div>${fd(v.m.date)} · ${sc(v)}</div><span class="${v.win ? 'W' : 'L'}">${esc(v.win ? nm(a) : nm(b))}</span></div>`).join('') : '<p class="mut">Para se v razpoložljivih podatkih še nista pomerila.</p>'}</div></div>
   <div class="sec"><div class="sec-h"><h2>Statistična napoved</h2></div>${predCard(a, b, predict(a, b))}</div>`;
  return h;
}

/* ---------- pogled: lestvica moči ---------- */
function vElo() {
  const mode = S.eld === 'last' ? 'last' : 'start';
  const delta = e => mode === 'last' ? (e.hist.length > 1 ? e.now - e.hist[e.hist.length - 2].elo : 0) : e.now - e.start;
  const lgs = [...new Set(D.pairs.map(p => curLeague(p.id)).filter(Boolean))].sort();
  const all = D.pairs.map(p => ({ p, e: eloOf(p.id), lg: curLeague(p.id) })).filter(r => r.e).sort((x, y) => y.e.now - x.e.now);
  const rank = new Map(all.map((r, i) => [r.p.id, i + 1])), rows = all.filter(r => !S.el || r.lg === S.el);
  const me = S.me && P(S.me) && rank.has(S.me) ? S.me : null;
  let mine = '';
  if (me) { const r = all.find(x => x.p.id === me), same = all.filter(x => x.lg === r.lg), inLg = same.findIndex(x => x.p.id === me) + 1;
    mine = `<div class="card flat mycard"><div class="eyebrow">★ Tvoj par</div><div class="myrank"><b>${rank.get(me)}.</b><span>mesto med ${all.length} pari</span></div><p class="sm mut">${esc(nm(me))} · ${inLg}. od ${same.length} v ${esc(lgName(r.lg))} · moč ${Math.round(r.e.now)} · <button class="lnkb" data-act="scrollme" style="color:var(--ac-text)">Pokaži v tabeli</button></p></div>`; }
  const sel = `<select data-el aria-label="Liga"><option value="">Vse lige</option>${lgs.map(l => `<option value="${esc(l)}" ${S.el === l ? 'selected' : ''}>${esc(lgName(l))}</option>`).join('')}</select>`;
  const tog = `<div class="chips" role="group" aria-label="Sprememba točk"><span class="xs mut3" style="align-self:center;margin-right:4px">Sprememba:</span><button class="chip ${mode === 'start' ? 'on' : ''}" data-eld="start">Od začetka</button><button class="chip ${mode === 'last' ? 'on' : ''}" data-eld="last">Zadnji turnir</button></div>`;
  return `<h1>Lestvica moči</h1><div class="card flat" style="margin:12px 0 18px"><p><b>Ni uradna lestvica iz Excelovih preglednic.</b> Je ocena moči parov iz uspešnosti v odigranih tekmah.</p><p class="sm mut" style="margin-top:8px">Vsak par ima število točk moči. Po vsaki tekmi se spremeni: zmaga proti močnejšemu paru ga dvigne bolj kot zmaga proti šibkejšemu. Več točk pomeni močnejši par.</p><details class="more"><summary>Kako se točno računa</summary><ul class="how"><li>Vsak par začne z začetnimi točkami glede na ligo (višja liga = več točk, 1. liga 1500).</li><li>Po vsaki tekmi zmagovalec točke dobi, poraženec jih toliko izgubi.</li><li>Koliko točk se premakne, je odvisno od moči nasprotnika: če premagaš močnejšega, dobiš veliko, če premagaš šibkejšega, malo.</li><li>Zmaga 2:0 šteje malo več kot zmaga 2:1.</li><li>Primer: par s 1500 točkami premaga par s 1400 točkami z 2:0 in dobi okoli 21 točk. Če izgubi, jih izgubi okoli 37.</li><li>Točke se ne ponastavijo ob napredovanju ali izpadu. Stolpec ± kaže spremembo od začetka sezone.</li></ul></details></div>${mine}
  <div class="flt" style="justify-content:space-between;align-items:center">${sel}${tog}</div>
  <div class="card" style="padding:8px 8px 4px"><table class="tbl"><thead><tr><th style="padding-left:14px"></th><th>Par</th><th class="hm">Liga</th><th class="r hm">Tekme</th><th class="r">Sprememba</th><th class="r" style="padding-right:14px">Moč</th></tr></thead><tbody>
  ${rows.map((r, i) => { const d = Math.round(delta(r.e)), isMe = S.me === r.p.id; return `<tr class="trow ${isMe ? 'me' : ''}" ${isMe ? 'id="me-row"' : ''} data-go="par/${esc(r.p.id)}"><td class="rk" style="padding-left:14px">${rank.get(r.p.id)}</td><td class="gname">${isMe ? '★ ' : ''}${esc(r.p.name)}</td><td class="hm"><span class="pill">${esc(lgName(r.lg))}</span></td><td class="r hm">${r.e.games}</td><td class="r" style="color:${eC(d)}">${sg(d)}</td><td class="r num" style="padding-right:14px"><b>${Math.round(r.e.now)}</b></td></tr>`; }).join('')}</tbody></table></div>
  <p class="xs mut3" style="margin-top:10px">Sprememba točk: ${mode === 'start' ? 'od začetka sezone' : 'v zadnjem odigranem turnirju para'}. Številka na levi je mesto med vsemi pari.</p>`;
}

/* ---------- ogrodje ---------- */
const TABS = [['home', 'home', 'Domov'], ['pairs', 'search', 'Iskanje'], ['elo', 'trophy', 'Lestvica'], ['profile', 'user', 'Profil']];
function chrome() {
  const on = S.route.v === 'pair' || S.route.v === 'result' || S.route.v === 'compare' ? 'pairs' : S.route.v, th = document.documentElement.dataset.theme;
  const tab = t => `<a class="tab ${on === t[0] ? 'on' : ''}" href="${href(t[0])}" ${on === t[0] ? 'aria-current="page"' : ''}>${ic(t[1])}<span>${t[2]}</span></a>`;
  $('#top').innerHTML = `<a class="logo" href="#/"><i>🏐</i><span>LUDUS <b>Scores</b></span></a><nav class="tabs" aria-label="Glavna navigacija">${TABS.map(tab).join('')}</nav><div class="sp"></div>
   <div class="seg" role="group" aria-label="Kategorija"><button data-act="sex" data-sex="M" class="${S.sex === 'M' ? 'on' : ''}" aria-pressed="${S.sex === 'M'}" title="Moški">M</button><button data-act="sex" data-sex="Z" class="${S.sex === 'Z' ? 'on' : ''}" aria-pressed="${S.sex === 'Z'}" title="Ženske">Ž</button></div>
   <button class="ibtn" id="rf" data-act="refresh" title="Osveži podatke" aria-label="Osveži podatke">${ic('refresh')}<span class="lbl">${S.upd ? hhmm(S.upd) : 'Osveži'}</span></button>
   <button class="ibtn" data-act="theme" title="Zamenjaj temo" aria-label="Zamenjaj temo">${ic(th === 'dark' ? 'sun' : 'moon')}</button>`;
  $('#bnav').innerHTML = TABS.map(tab).join('');
}
function render() {
  pushSync();
  if (S.route.v === 'result' && RAW && S.route.sex !== S.sex) setSex(S.route.sex);
  charts.forEach(c => c.destroy()); charts = []; chrome();
  const app = $('#app');
  if (!D) { app.innerHTML = S.loading ? '<div class="skel"></div><div class="skel"></div><div class="skel"></div>' : `<div class="view">${empty('Podatkov ni mogoče pridobiti', esc(S.err || '') + '<br><br><button class="btn pri" data-act="refresh">Poskusi znova</button>')}</div>`; return; }
  if (!D.matches.length) { chrome(); app.innerHTML = `<div class="view">${empty('Za ' + (S.sex === 'Z' ? 'ženske' : 'moške') + ' še ni podatkov', 'Preglednice za to kategorijo se še niso naložile. Poskusi osvežiti ali preklopi kategorijo.')}</div>`; return; }
  const err = S.err ? `<div class="foot-warn" role="status">⚠️ ${esc(S.err)}</div>` : '';
  const f = S.cached && S.fetched ? `Prikazani podatki iz ${new Date(S.fetched).toLocaleString('sl-SI', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}, osvežujem …` : S.fetched ? `${DataSource.mode === 'live' || DataSource.mode === 'api' ? 'Podatki iz preglednic' : DataSource.mode === 'cache' ? 'Zadnje uspešno branje na tej napravi' : 'Posnetek podatkov'}:${new Date(S.fetched).toLocaleString('sl-SI', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })} · osvežitev vsakih ${CFG.REFRESH_MIN} min` : '';
  const ds = $('.days'), dl = ds ? ds.scrollLeft : null, y = scrollY, keep = !S.anim, sl = {}; document.querySelectorAll('.chips.scroll').forEach(r => { if (r.dataset.row) sl[r.dataset.row] = r.scrollLeft; });
  app.innerHTML = `<div class="view${S.anim ? ' anim' : ''}">${({ home: vHome, pairs: vPairs, pair: vPair, compare: vCompare, elo: vElo, result: vResult, profile: vProfile })[S.route.v]()}<footer>${err}${f}</footer></div>`;
  const d2 = $('.days'), on = d2 && d2.querySelector('.day.on');
  if (d2 && on) { if (dl != null && !S.center) d2.scrollLeft = dl; else d2.scrollLeft = on.getBoundingClientRect().left - d2.getBoundingClientRect().left + d2.scrollLeft - d2.clientWidth / 2 + on.offsetWidth / 2; }
  /* vrstice filtrov se pomikajo vodoravno: ohrani položaj, ob izbiri lige ali kategorije pa pokaži izbrani filter */
  document.querySelectorAll('.chips.scroll').forEach(r => { const on = r.querySelector('.chip.on'), k = r.dataset.row; if (!S.center && k && sl[k] != null) r.scrollLeft = sl[k]; else if (on) r.scrollLeft = Math.max(0, on.offsetLeft - (r.clientWidth - on.offsetWidth) / 2); });
  if (d2) S.center = false;
  if (keep) jumpTo(y);
  S.anim = false; after();
}

/* ---------- grafi ---------- */
function after() {
  if ($('#sharecv') && D) { const x = resultData(S.route.tid, S.route.id); if (x) { S.card = x; drawCard($('#sharecv'), x); } }
  const id = S.route.id || S.me, tx = cssv('--tx3'), gr = cssv('--line'), ac = cssv('--ac-text'), win = cssv('--win'), lose = cssv('--lose');
  Chart.defaults.font.family = cssv('--font'); Chart.defaults.color = tx;
  const ax = { ticks: { color: tx }, grid: { color: gr }, border: { display: false } }, axx = { ticks: { color: tx }, grid: { display: false }, border: { display: false } };
  if ($('#eloc')) { const e = eloOf(id); charts.push(new Chart($('#eloc'), { type: 'line', data: { labels: e.hist.map(h => h.date ? ld(h.date).toLocaleDateString('sl-SI', { day: 'numeric', month: 'numeric' }) : 'Začetek'), datasets: [{ data: e.hist.map(h => Math.round(h.elo)), borderColor: ac, backgroundColor: cssv('--ac-soft'), fill: true, pointBackgroundColor: ac, pointRadius: 5, borderWidth: 2.5, tension: .3 }] }, options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: ax, x: axx } } })); }
  if ($('#setc')) { const s = stats(id); charts.push(new Chart($('#setc'), { type: 'bar', data: { labels: ['1. set', '2. set', '3. set'], datasets: [{ data: s.ps.map(p => pc(p.w, p.n)), backgroundColor: ac, borderRadius: 8, maxBarThickness: 46 }] }, options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { ...ax, min: 0, max: 100, ticks: { color: tx, callback: v => v + ' %' } }, x: axx } } })); }
  if ($('#prog')) {
    const ts = D.tournaments, ys = ts.map(t => { const g = t.groups.find(g => g.ids.includes(id)); return g ? lvl(g.league) : null; }), v = ys.filter(y => y != null);
    if (!v.length) { $('#prog').closest('.card').innerHTML = '<p class="mut">Ni podatkov o ligah.</p>'; return; }
    const col = ts.map(t => !t.played ? tx : t.results[id]?.move === 'up' ? win : t.results[id]?.move === 'down' ? lose : ac);
    charts.push(new Chart($('#prog'), { type: 'line', data: { labels: ts.map(t => ld(t.date).toLocaleDateString('sl-SI', { day: 'numeric', month: 'numeric' })), datasets: [{ data: ys, stepped: true, borderColor: ac, pointBackgroundColor: col, pointRadius: 7, pointHoverRadius: 9, borderWidth: 2.5, spanGaps: true }] },
      options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => (D.cfg.maxLv + 1 - c.raw) + '. liga' } } }, scales: { y: { ...ax, min: Math.min(...v) - 1, max: Math.max(...v) + 1, ticks: { stepSize: 1, color: tx, callback: x => x >= 1 && x <= D.cfg.maxLv ? (D.cfg.maxLv + 1 - x) + '. liga' : '' } }, x: axx },
        onClick: (e, el) => { if (!el.length) return; const t = ts[el[0].index], r = t.results[id], ms = D.matches.filter(m => m.tid === t.id && m.status === 'played' && (m.a === id || m.b === id)).map(m => view(m, id)); $('#pd').innerHTML = `<b style="color:var(--tx)">${fd(t.date)}</b> · ${esc(lgName((t.groups.find(g => g.ids.includes(id)) || {}).league))}` + (t.played && r ? ` · ${r.rank}. mesto · ${r.move === 'up' ? 'napredovanje' : r.move === 'down' ? 'izpad' : 'obstanek'}<br>` + ms.map(v => `${esc(nm(v.opp))}: ${sc(v)} (${v.win ? 'Z' : 'P'})`).join('<br>') : '<br>Turnir še ni odigran.'); } } }));
  }
}

/* ---------- dogodki ---------- */
async function shareAct(kind) {
  const x = S.card, cv = $('#sharecv'), msg = $('#shmsg'); if (!x || !cv) return;
  const say = s => { if (msg) msg.textContent = s; }, url = resUrl(x.t.id, x.id);
  const blob = () => new Promise(r => cv.toBlob(r, 'image/png'));
  try {
    if (kind === 'copy') { await navigator.clipboard.writeText(url); say('Povezava je kopirana.'); return; }
    const b = await blob();
    if (kind === 'dl') { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = cardFile(x); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); say('Slika je shranjena.'); return; }
    const f = new File([b], cardFile(x), { type: 'image/png' }), data = { title: 'LUDUS Scores', text: shareText(x), url };
    if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ ...data, files: [f] }); else await navigator.share(data);
  } catch (e) { if (e && e.name !== 'AbortError') say(kind === 'copy' ? 'Kopiranje ni uspelo, kopiraj povezavo iz naslovne vrstice.' : 'Deljenje ni uspelo, poskusi Prenesi sliko.'); }
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-go],[data-day],[data-lg],[data-filter],[data-act],[data-fav],[data-mode],[data-follow],[data-compare],[data-eld],[data-unfollow],[data-folsel]'); if (!t) return;
  if (t.dataset.lg !== undefined) { S.lg = t.dataset.lg; S.center = true; render(); }
  else if (t.dataset.go) go('/' + t.dataset.go);
  else if (t.dataset.day) { S.day = t.dataset.day; render(); }
  else if (t.dataset.filter) { S.filter = t.dataset.filter; render(); }
  else if (t.dataset.fav) { if (S.me === t.dataset.fav) { S.me = null; store.del(meKey(S.sex)); } else { S.me = t.dataset.fav; store.set(meKey(S.sex), S.me); S.mode = 'mine'; S.fol = S.fol.filter(x => x !== S.me); saveFol(); } render(); }
  else if (t.dataset.act === 'sex') {
    const n = t.dataset.sex === 'Z' ? 'Z' : 'M'; if (n === S.sex || !RAW) return;
    setSex(n); if (S.route.v === 'pair' || S.route.v === 'result') go('#/'); else render();
  }
  else if (t.dataset.mode) { S.mode = t.dataset.mode === 'all' ? 'all' : 'mine'; S.adding = false; S.anim = true; render(); }
  else if (t.dataset.eld) { S.eld = t.dataset.eld === 'last' ? 'last' : 'start'; render(); }
  else if (t.dataset.act === 'scrollme') { if (!$('#me-row')) { S.el = ''; render(); } const el = $('#me-row'); if (el) { if (LENIS) LENIS.scrollTo(el, { offset: -(innerHeight - el.offsetHeight) / 2 }); else el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }
  else if (t.dataset.compare) { if (S.me && P(S.me)) { S.ca = S.me; S.cb = t.dataset.compare; go('#/primerjava'); } }
  else if (t.dataset.follow) { const id = t.dataset.follow; if (id !== S.me) { S.fol = S.fol.includes(id) ? S.fol.filter(x => x !== id) : [...S.fol, id].slice(-8); S.off.delete(id); saveFol(); } S.adding = false; S.fq = ''; render(); }
  else if (t.dataset.unfollow) { const id = t.dataset.unfollow; S.fol = S.fol.filter(x => x !== id); S.off.delete(id); saveFol(); render(); }
  else if (t.dataset.folsel) { const id = t.dataset.folsel; if (S.off.has(id)) S.off.delete(id); else S.off.add(id); render(); }
  else if (t.dataset.act === 'addfol') { if (S.route.v !== 'home') { S.adding = true; S.fq = ''; S.mode = 'mine'; go('#/'); } else { S.adding = !S.adding; S.fq = ''; render(); } }
  else if (t.dataset.act === 'invoff') { store.set('ludus_invite_off', '1'); render(); }
  else if (t.dataset.act === 'unme') { S.me = null; store.del(meKey(S.sex)); S.pq = ''; render(); }
  else if (t.dataset.act === 'install') installApp();
  else if (t.dataset.act === 'pushsx') pushSetSex(t.dataset.sx, !!t.dataset.on);
  else if (t.dataset.act === 'instlater') { store.set('ludus_inst_off', String(Date.now())); render(); }
  else if (t.dataset.act === 'pushlater') { store.set('ludus_push_ask_off', S.sex + ':' + (S.me || '')); render(); }
  else if (t.dataset.act === 'pushtest') pushTest();
  else if (t.dataset.act === 'share' || t.dataset.act === 'dl' || t.dataset.act === 'copy') shareAct(t.dataset.act);
  else if (t.dataset.act === 'refresh') refresh(true);
  else if (t.dataset.act === 'theme') { const n = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = n; store.set('ludus_theme', n); render(); }
});
document.addEventListener('input', e => { const q = e.target.dataset.q; if (!q) return; if (q === 'me') { S.pq = e.target.value; $('#sugs').innerHTML = e.target.dataset.blank && !S.pq.trim() ? '' : meList(S.pq); } else if (q === 'fol') { S.fq = e.target.value; $('#sugs').innerHTML = folList(S.fq); } else { S.eq = e.target.value; $('#sugs').innerHTML = searchList(S.eq); } });
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.fl) { S.fl[t.dataset.fl] = t.value; render(); }
  if (t.dataset.cmp) { S[t.dataset.cmp === 'a' ? 'ca' : 'cb'] = t.value; render(); }
  if (t.dataset.el !== undefined) { S.el = t.value; render(); }
});

parseHash();
/* takoj pokaži zadnje podatke, shranjene v tej napravi, in jih v ozadju osveži (pri prvem obisku ostane čakalni zaslon) */
{ const c = readCache(); if (c && c.docs && c.docs.length) { try { RAW = c; D = buildD(RAW); S.fetched = c.fetchedAt; S.upd = new Date(c.fetchedAt); S.loading = false; S.shown = true; S.anim = true; S.cached = true; DataSource.mode = 'cache'; } catch (e) { RAW = null; D = null; } } }
render(); refresh(); pushState();
setInterval(() => { if (!document.hidden) refresh(); }, CFG.REFRESH_MIN * 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && (!S.upd || Date.now() - S.upd > 30000)) refresh(); });
