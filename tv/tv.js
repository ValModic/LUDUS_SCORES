/* LUDUS Scores TV: pregled za televizijo. Nobena stran v aplikaciji nima povezave sem.
   Parametri za preizkus: ?date=2026-11-15 (drug dan), ?screen=courts ali ?screen=tables (zaklenjen zaslon). */
(() => {
  const API = 'https://ludus-scores.modic-val.workers.dev/api/sheets', FALLBACK = '../data/sheets.json', SITE = 'https://valmodic.github.io/LUDUS_SCORES/';
  const $ = s => document.querySelector(s), params = new URLSearchParams(location.search);
  /* časi v sekundah iz povezave: ?igrisca=30&tabele=15&rezultati=9 (brez parametra veljajo privzete vrednosti) */
  const sec = (k, def) => { const v = parseFloat(params.get(k)); return v >= 3 && v <= 600 ? v * 1000 : def; };
  const REFRESH_MS = 20000, T_COURTS = sec('igrisca', 30000), T_TABLES = sec('tabele', 15000), T_TICKER = sec('rezultati', 9000), MAX_TABLES = 8, TICKER_ROWS = 3, RELOAD_MS = 4 * 3600 * 1000;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const minutes = s => { const m = /^(\d{1,2}):(\d\d)/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : null; };
  const todayISO = () => { const x = params.get('date'); if (x && /^\d{4}-\d\d-\d\d$/.test(x)) return x; const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const lgName = lg => { const [n, g] = String(lg).split('.'); return `${n}. liga${g ? ' ' + g : ''}`; };
  const SEXL = { M: 'Moški', Z: 'Ženske' };
  const hhmm = d => d.toLocaleTimeString('sl-SI', { hour: '2-digit', minute: '2-digit' });

  /* ---------- podatki ---------- */
  let DATA = null, lastOk = null, failing = false;
  function normalize(j) {
    if (j.docs) j.docs = j.docs.map(d => d.raw ? { id: d.id, g: d.g, title: d.title, tabs: d.names.map((n, i) => ({ name: n, rows: (d.raw.valueRanges && d.raw.valueRanges[i] && d.raw.valueRanges[i].values) || [] })) } : d);
    return j;
  }
  async function getJson(url) {
    const r = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' }), j = await r.json();
    if (!r.ok || j.error) throw new Error(j.error || r.status);
    return normalize(j);
  }
  const build = j => ({
    M: LudusModel.buildFromSheets(j.docs.filter(d => (d.g || 'M') === 'M'), LudusModel.SEX.M),
    Z: LudusModel.buildFromSheets(j.docs.filter(d => d.g === 'Z'), LudusModel.SEX.Z), fetchedAt: j.fetchedAt
  });
  async function load() {
    try { const j = await getJson(API); DATA = build(j); lastOk = new Date(); failing = false; try { localStorage.setItem('ludus_tv', JSON.stringify(j)); } catch (e) { } }
    catch (e) {
      failing = true;
      if (!DATA) { try { const c = JSON.parse(localStorage.getItem('ludus_tv')); if (c) { DATA = build(c); lastOk = new Date(c.fetchedAt); } } catch (e2) { } }
      if (!DATA) { try { const j = await getJson(FALLBACK); DATA = build(j); lastOk = new Date(j.fetchedAt); } catch (e3) { } }
    }
    render();
  }

  /* ---------- današnji turnirji ---------- */
  function todays() {
    const day = todayISO(), out = [];
    for (const sx of ['M', 'Z']) {
      const D = DATA && DATA[sx]; if (!D) continue;
      const names = new Map(D.pairs.map(p => [p.id, p.name]));
      D.tournaments.filter(t => t.date === day).forEach(t => out.push({ sx, D, t, names, ms: D.matches.filter(m => m.tid === t.id) }));
    }
    return out;
  }
  function standings(ms, t, grp) {
    const g = t.groups.find(x => x.grp === grp); if (!g) return [];
    const st = {}; g.ids.forEach(id => st[id] = { id, n: 0, w: 0, l: 0, sd: 0, pd: 0, pts: 0 });
    ms.filter(m => m.kind === 'g' && m.grp === grp && m.status === 'played').forEach(m => {
      const A = st[m.a], B = st[m.b]; if (!A || !B) return; A.n++; B.n++;
      if (m.draw) { A.pts++; B.pts++; } else { const w = m.winner === m.a ? A : B, l = w === A ? B : A; w.w++; l.l++; w.pts += 2; }
      m.sets.forEach(([x, y]) => { A.pd += x - y; B.pd += y - x; A.sd += x > y ? 1 : -1; B.sd += x > y ? -1 : 1; });
    });
    const rows = Object.values(st).sort((x, y) => y.pts - x.pts || y.sd - x.sd || y.pd - x.pd);
    if (g.ordered && g.ordered.length) { const ix = new Map(g.ordered.map((id, i) => [id, i])); rows.sort((a, b) => (ix.has(a.id) ? ix.get(a.id) : 99) - (ix.has(b.id) ? ix.get(b.id) : 99)); } /* vrstni red iz preglednice */
    return rows;
  }
  const kindLab = m => m.kind === 'g' ? `skupina ${m.grp}` : m.kind === 'x' ? 'križni boj' : m.kind === 'o' ? 'obstanek' : (m.lab || 'tekma za mesto').replace(/^za/i, 'Za').trim();
  const sg = n => (n > 0 ? '+' : '') + n;

  /* zadnja tekma: zmagovalec prvi, rezultat po setih iz njegove strani (neodločeno: po vrstnem redu iz preglednice) */
  function lastHTML(x) {
    const m = x.m, nameOf = id => esc(x.names.get(id) || '?'), flip = m.winner === m.b, draw = !m.winner;
    const w = flip ? m.b : m.a, l = flip ? m.a : m.b, sets = m.sets.map(s => flip ? [s[1], s[0]] : s);
    const sw = sets.filter(s => s[0] > s[1]).length, sl = sets.filter(s => s[0] < s[1]).length;
    const sc = sets.length ? `${sw}:${sl}` : '';
    return `<div class="lastm"><small>Zadnja tekma</small><div class="vs"><span class="win">${nameOf(w)}</span>${sc ? `<b class="sc">${sc}</b>` : ''}<span class="lose">${nameOf(l)}</span></div>${sets.length ? `<div class="sets">${sets.map(s => s.join(':')).join(' · ')}${draw ? ' · neodločeno' : ''}${m.kind === 'p' && sets.length === 1 && Math.min(...sets[0]) === 0 && Math.max(...sets[0]) >= 15 ? ' · predaja' : ''}</div>` : ''}</div>`;
  }

  /* ---------- zaslon 1: igrišča ---------- */
  function courtsHTML(items) {
    const all = items.flatMap(it => it.ms.map(m => ({ ...it, m })));
    /* vsaka skupina igra na enem igrišču: če je igrišče vpisano pri nekaterih tekmah skupine, velja za vse */
    const lane = new Map();
    all.filter(x => x.m.kind === 'g' && x.m.court).forEach(x => { const k = x.sx + x.t.id + '|' + x.m.grp, c = lane.get(k) || {}; c[x.m.court] = (c[x.m.court] || 0) + 1; lane.set(k, c); });
    const laneCourt = k => { const c = lane.get(k); return c ? Object.entries(c).sort((a, b) => b[1] - a[1])[0][0] : ''; };
    const courtOf = x => x.m.court || (x.m.kind === 'g' ? laneCourt(x.sx + x.t.id + '|' + x.m.grp) : '');
    /* ključ kartice: igrišče, če je znano; sicer skupina turnirja (igrišče še ni vpisano) ali izločilni boji */
    /* tekma brez igrišča (npr. predaja) ne dobi svoje kartice, če so na turnirju igrišča že vpisana; če jih še ni, ostanejo kartice po skupinah */
    const hasCourt = new Set(all.filter(x => x.m.court).map(x => x.sx + x.t.id));
    for (let i = all.length - 1; i >= 0; i--) if (!courtOf(all[i]) && hasCourt.has(all[i].sx + all[i].t.id)) all.splice(i, 1);
    const keyOf = x => courtOf(x) ? 'c' + courtOf(x) : x.m.kind === 'g' ? 'L' + x.sx + x.t.id + '|' + x.m.grp : 'K' + x.sx + x.t.id;
    const groups = new Map(); all.forEach(x => { const k = keyOf(x); (groups.get(k) || groups.set(k, []).get(k)).push(x); });
    const rank = k => k[0] === 'c' ? [0, parseFloat(k.slice(1)) || 99, k] : k[0] === 'L' ? [1, 0, k] : [2, 0, k];
    const keys = [...groups.keys()].sort((a, b) => { const x = rank(a), y = rank(b); return x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2]); });
    const tm = x => minutes(x.m.time) ?? 9999;
    const nm = (x, id) => esc(x.names.get(id) || '?');
    const lab = x => `${SEXL[x.sx]} · ${esc(lgName(x.m.league))} · ${esc(kindLab(x.m))}`;
    const cards = keys.map(k => {
      const list = groups.get(k).slice().sort((a, b) => tm(a) - tm(b) || a.m.order - b.m.order);
      const open = list.filter(x => x.m.status !== 'played'), played = list.filter(x => x.m.status === 'played');
      const cur = open[0], nxt = open.slice(1, 3), last = played[played.length - 1], first = list[0];
      const title = k[0] === 'c' ? `IGRIŠČE ${esc(k.slice(1))}` : k[0] === 'L' ? `SKUPINA ${esc(first.m.grp)}` : 'IZLOČILNI BOJI';
      const head = k[0] === 'c' ? (cur ? lab(cur) : (last ? lab(last) : '')) : `${SEXL[first.sx]} · ${esc(lgName(first.m.league))}`;
      let body;
      if (cur) body = `<div class="now"><small>${cur.m.time ? `<b>${esc(cur.m.time)}</b> · ` : ''}Na vrsti po razporedu</small><div class="vs"><span>${nm(cur, cur.m.a)}</span><i>proti</i><span>${nm(cur, cur.m.b)}</span></div></div>`;
      else body = `<div class="now done"><small>Konec za danes</small>${last ? lastHTML(last) : ''}</div>`;
      const nextRow = nxt.length ? `<div class="next"><b>SLEDI</b><div class="nl">${nxt.map(x => `<div>${x.m.time ? `<span class="nt">${esc(x.m.time)}</span>` : ''}${nm(x, x.m.a)} <span class="vsx">:</span> ${nm(x, x.m.b)}</div>`).join('')}</div></div>` : (cur ? `<div class="next"><b>SLEDI</b><span class="nt">zadnja tekma</span></div>` : '<div></div>');
      return `<section class="court"><div class="court-h"><h2>${title}</h2><span class="lab">${head}</span></div>${body}${nextRow}</section>`;
    });
    const cols = cards.length <= 1 ? 1 : cards.length <= 4 ? 2 : 3;
    return `<div class="courts" style="--cols:${cols}">${cards.join('')}</div>`;
  }

  /* ---------- zaslon 2: tabele skupin ---------- */
  function allTables(items) {
    const out = [];
    items.forEach(it => ['A', 'B'].forEach(grp => {
      const rows = standings(it.ms, it.t, grp); if (!rows.length) return;
      out.push({ title: `${SEXL[it.sx]} · ${lgName(it.t.lg)}`, grp, rows, t: it.t, names: it.names });
    }));
    return out;
  }
  function tablesHTML(tables) {
    const cols = tables.length <= 4 ? 2 : tables.length <= 6 ? 3 : 4;
    const html = tables.map(tb => {
      const any = tb.rows.some(r => r.n);
      return `<section class="tbl"><h3>Skupina ${tb.grp}<span>${esc(tb.title)}</span></h3><table><thead><tr><th></th><th>Par</th><th>Z</th><th>P</th><th>±S</th></tr></thead><tbody>${tb.rows.map((r, i) => {
        const mv = (tb.t.results[r.id] || {}).move;
        return `<tr class="${any && i < 2 ? 'top' : ''}"><td class="rk">${i + 1}</td><td class="nm">${esc(tb.names.get(r.id) || '?')}${mv === 'up' ? '<span class="mv up">▲</span>' : mv === 'down' ? '<span class="mv down">▼</span>' : ''}</td><td>${r.w}</td><td>${r.l}</td><td class="${r.sd > 0 ? 'pos' : r.sd < 0 ? 'neg' : ''}">${any ? sg(r.sd) : '–'}</td></tr>`;
      }).join('')}</tbody></table></section>`;
    }).join('');
    const dense = Math.max(...tables.map(tb => tb.rows.length)) >= 5; /* skupine s 5 ekipami: manjši razmiki, da spodnja vrstica ni stisnjena */
    return `<div class="tables${dense ? ' dense' : ''}" style="--cols:${cols}">${html}</div>`;
  }

  /* ---------- brez turnirja ---------- */
  function idleHTML() {
    const day = todayISO(), up = [];
    for (const sx of ['M', 'Z']) { const D = DATA && DATA[sx]; if (D) D.tournaments.filter(t => t.date > day).forEach(t => up.push({ sx, t })); }
    up.sort((a, b) => a.t.date < b.t.date ? -1 : 1);
    if (!up.length) return `<div class="idle"><h2>Danes ni turnirja</h2></div>`;
    const d = up[0].t.date, same = up.filter(x => x.t.date === d), dt = new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
    return `<div class="idle"><h2>Danes ni turnirja</h2><p>Naslednji turnir: ${esc(dt.toLocaleDateString('sl-SI', { weekday: 'long', day: 'numeric', month: 'long' }))}</p><div class="chips">${same.map(x => `<span>${esc(SEXL[x.sx])} · ${esc(lgName(x.t.lg))}</span>`).join('')}</div></div>`;
  }

  /* ---------- trak zadnjih rezultatov ---------- */
  function recentResults() {
    const mk = (sx, D, ms) => { const names = new Map(D.pairs.map(p => [p.id, p.name])); return ms.filter(m => m.status === 'played' && (m.sets.length || m.draw)).map(m => ({ sx, m, names })); };
    let res = [];
    const day = todayISO();
    for (const sx of ['M', 'Z']) { const D = DATA && DATA[sx]; if (!D) continue; const ts = D.tournaments.filter(t => t.date === day); res = res.concat(mk(sx, D, D.matches.filter(m => ts.some(t => t.id === m.tid)))); }
    if (!res.length) { /* ni današnjih rezultatov: pokaži zadnji turnir pred današnjim dnevom */
      for (const sx of ['M', 'Z']) { const D = DATA && DATA[sx]; if (!D) continue; const past = D.tournaments.filter(t => t.date < day && t.played); const ld = past.length ? past[past.length - 1].date : null; if (ld) res = res.concat(mk(sx, D, D.matches.filter(m => m.date === ld))); }
    }
    return res.sort((a, b) => (b.m.date < a.m.date ? -1 : b.m.date > a.m.date ? 1 : 0) || (minutes(b.m.time) ?? 0) - (minutes(a.m.time) ?? 0) || b.m.order - a.m.order).slice(0, 18);
  }
  const score = m => { if (m.sets.length) { const a = m.sets.filter(s => s[0] > s[1]).length, b = m.sets.filter(s => s[0] < s[1]).length; return `${a}:${b}`; } return m.sets.length ? m.sets[0].join(':') : ''; };
  let tick = 0;
  function tickerHTML() {
    const res = recentResults();
    if (!res.length) return `<div class="r"><span>Rezultati se bodo pojavili po prvih odigranih tekmah.</span></div>`;
    const pages = Math.ceil(res.length / TICKER_ROWS), page = tick % pages, rows = res.slice(page * TICKER_ROWS, page * TICKER_ROWS + TICKER_ROWS);
    return rows.map(x => { const n = id => esc(x.names.get(id) || '?'), wa = x.m.winner === x.m.a, wb = x.m.winner === x.m.b;
      return `<div class="r"><span><span class="tg">${x.sx === 'Z' ? 'Ž' : 'M'} ${esc(String(x.m.league).includes('.') ? x.m.league : x.m.league + '.')}</span><span class="${wa ? 'w' : ''}">${n(x.m.a)}</span> / <span class="${wb ? 'w' : ''}">${n(x.m.b)}</span></span><b><span class="sc">${esc(score(x.m))}</span>${x.m.sets.length ? `<em class="ss">${x.m.sets.map(s => `<span>${esc(s.join(':'))}</span>`).join('')}${x.m.kind === 'p' && x.m.sets.length === 1 && Math.min(...x.m.sets[0]) === 0 && Math.max(...x.m.sets[0]) >= 15 ? '<span class="fw">predaja</span>' : ''}</em>` : ''}</b></div>`; }).join('');
  }

  /* ---------- vrtenje zaslonov ---------- */
  let screens = [], idx = 0, timer = null;
  function buildScreens(items) {
    if (!items.length) return [{ id: 'idle', title: 'Pregled', html: idleHTML(), ms: 15000 }];
    const list = [{ id: 'courts', title: 'Pregled igrišč', html: courtsHTML(items), ms: T_COURTS }];
    const tables = allTables(items);
    for (let i = 0; i < tables.length; i += MAX_TABLES) list.push({ id: 'tables' + i, title: 'Tabele skupin', html: tablesHTML(tables.slice(i, i + MAX_TABLES)), ms: T_TABLES });
    const lock = params.get('screen');
    if (lock === 'courts') return [list[0]]; if (lock === 'tables' && list[1]) return [list[1]];
    return list;
  }
  /* imena parov čim večja: če se vsebina kartice ne prilega, pisavo korakoma zmanjšamo */
  function fitCourts() {
    document.querySelectorAll('.court').forEach(c => {
      let s = 3.1; c.style.removeProperty('--vs');
      while (c.scrollHeight > c.clientHeight + 1 && s > 1.9) { s = Math.round((s - 0.1) * 10) / 10; c.style.setProperty('--vs', s + 'rem'); }
    });
  }
  function draw() { const s = screens[idx % screens.length] || { html: '', title: '' }; $('#screen').innerHTML = s.html; $('#title').textContent = s.title; fitCourts(); }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitCourts); /* ko se naložijo pisave, se mere spremenijo */
  addEventListener('resize', fitCourts);
  function render() {
    screens = buildScreens(todays()); if (idx >= screens.length) idx = 0;
    draw(); $('#ticker').innerHTML = tickerHTML();
    const st = $('#status'), age = lastOk ? Math.round((Date.now() - lastOk) / 1000) : null;
    st.textContent = lastOk ? `Podatki iz ${hhmm(lastOk)}${failing ? ' · povezava ne deluje, prikazani so zadnji znani podatki' : ''}` : 'Nalagam podatke …';
    st.classList.toggle('warn', failing || (age != null && age > 180));
  }
  function schedule() {
    clearTimeout(timer);
    const s = screens[idx % screens.length]; if (!s) { timer = setTimeout(schedule, 2000); return; }
    timer = setTimeout(() => {
      if (screens.length > 1) { const el = $('#screen'); el.classList.add('out'); setTimeout(() => { idx = (idx + 1) % screens.length; draw(); el.classList.remove('out'); schedule(); }, 400); }
      else schedule();
    }, s.ms);
  }

  /* ---------- QR koda in ura ---------- */
  function drawQR() {
    try {
      const qr = qrcode(0, 'M'); qr.addData(SITE); qr.make();
      const n = qr.getModuleCount(), q = 2; let r = '';
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) r += `<rect x="${x + q}" y="${y + q}" width="1.02" height="1.02"/>`;
      $('#qr').innerHTML = `<svg viewBox="0 0 ${n + 2 * q} ${n + 2 * q}" shape-rendering="crispEdges" fill="#000">${r}</svg>`;
    } catch (e) { $('#qr').textContent = ''; }
  }
  const clock = () => { $('#clock').textContent = hhmm(new Date()); };

  /* ---------- zagon ---------- */
  drawQR(); clock(); setInterval(clock, 15000);
  setInterval(() => { tick++; $('#ticker').innerHTML = tickerHTML(); }, T_TICKER);
  load().then(schedule); setInterval(load, REFRESH_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  setTimeout(() => location.reload(), RELOAD_MS); /* občasna ponovna naložitev, da stran dobi nove različice */
  const wake = async () => { try { if (navigator.wakeLock) await navigator.wakeLock.request('screen'); } catch (e) { } };
  wake(); document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
})();
