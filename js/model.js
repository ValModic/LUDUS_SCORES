/* Podatkovni model: razčlenjevalnik surovih vrstic Google Sheets (en zavihek = en krog lige).
   Logika je prenesena iz LUDUS-STATS-main/index.html (buildFromSheets) brez spremembe pravil. */
(function (root) {
  const SEASON_YEAR = 2026;
  const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[‐-―−-]/g, ' ').replace(/\s+/g, ' ').trim();

  /* Pravila po kategoriji. maxLv = najnižja liga (iz nje se ne izpada), draws = lige, kjer se skupinske tekme igrajo na 2 seta
     in je 1:1 neodločeno, expected = število tekem na turnir (skupinske + križne + za mesta + obstanek). */
  const SEX = {
    M: { label: 'Moški', maxLv: 6, draws: [6], teams: () => 8, expected: lv => lv === 6 ? 27 : 20 },
    Z: { label: 'Ženske', maxLv: 3, draws: [2, 3], teams: lv => lv === 1 ? 8 : 10, expected: lv => lv === 1 ? 20 : 29 }
  };

  function buildFromSheets(docs, cfg) {
    cfg = cfg || SEX.M;
    const PM = {}, pairs = [], matches = [], tournaments = [];
    const cap = s => s.toLowerCase().replace(/(^|\s|-)\S/g, x => x.toUpperCase());
    const pid = n => {
      const k = String(n).split('=')[0].replace(/\*/g, '').replace(/\s*\/\s*/g, ' / ').replace(/\s+/g, ' ').trim(), id = norm(k).replace(/[^a-z0-9]+/g, '_');
      if (!PM[id]) { PM[id] = { id, name: k.split(' / ').map(cap).join(' – ') }; pairs.push(PM[id]); }
      return id;
    };
    const idOf = n => norm(String(n).split('=')[0].replace(/\*/g, '').replace(/\s*\/\s*/g, ' / ').replace(/\s+/g, ' ').trim()).replace(/[^a-z0-9]+/g, '_');
    const isP = s => typeof s === 'string' && s.includes('/'), num = v => v === '' || v == null || isNaN(+v) ? null : +v;
    /* zavihek → liga in krog. Oznaka lige iz imena zavihka (6.A - 2. KROG …) ima prednost pred napisom v glavi, ki ga organizator pri kopiji zavihka včasih ne popravi */
    const tabInfo = tab => {
      const R = tab.rows, hd = R.slice(0, 4).map(r => (r && r[2]) || '').find(x => /LIGA/i.test(x)) || '';
      const h = /(\d)(?:\.([AB]))?\.?\s*LIGA\s*_\s*(\d+)\.\s*KROG/i.exec(hd), d = /\((\d+)\.\s*(\d+)\.\)/.exec(tab.name);
      if (!h || !d) return null; /* preskoči predloge (X. LIGA) in pomožne zavihke */
      const nm = /^\s*(\d)\.([AB])\b/i.exec(tab.name), lg = nm ? nm[1] + '.' + nm[2].toUpperCase() : h[1] + (h[2] ? '.' + h[2].toUpperCase() : '');
      return { R, h, d, lg, key: lg + '_' + h[3] };
    };
    /* več zavihkov za isti turnir (npr. "…_2" po spremembi skupin): obdržimo tistega z največ vpisanimi rezultati, ob izenačenju poznejšega */
    const best = new Map();
    docs.forEach(doc => doc.tabs.forEach(tab => {
      const ti = tabInfo(tab); if (!ti) return;
      const n = ti.R.filter(r => r && /^\(\d\)-\(\d\)$/.test(String(r[4] || '').trim()) && (String(r[6] == null ? '' : r[6]) !== '' || String(r[8] == null ? '' : r[8]) !== '')).length, cur = best.get(ti.key);
      if (!cur || n >= cur.n) best.set(ti.key, { tab, n });
    }));
    docs.forEach(doc => doc.tabs.forEach(tab => {
      const ti = tabInfo(tab); if (!ti || best.get(ti.key).tab !== tab) return; /* nadomeščene zavihke preskočimo */
      const R = ti.R, h = ti.h, d = ti.d, lg = ti.lg, lv = +h[1], mo = +d[2], date = `${mo >= 9 ? SEASON_YEAR : SEASON_YEAR + 1}-${String(mo).padStart(2, '0')}-${String(+d[1]).padStart(2, '0')}`;
      const t = { id: lg + '_' + h[3], lg, date, name: h[3] + '. krog', played: false, groups: [], results: {} }, gid = { A: new Set(), B: new Set() }, ms = [];
      R.slice(2, 9).forEach(r => { if (!r) return; if (isP(r[2])) gid.A.add(pid(r[2])); if (isP(r[9])) gid.B.add(pid(r[9])); });
      let grp = 'A', k = 0; const pend = [];
      R.forEach(r => {
        if (!r) return;
        const g = /^SKUPINA\s+([AB])\b/i.exec(String(r[2] || '')); if (g) { grp = g[1].toUpperCase(); return; }
        const lab = String(r[4] || '').trim(), kind = /^\(\d\)-\(\d\)$/.test(lab) ? 'g' : /^\(A\d\):\(B\d\)$/.test(lab) ? 'x' : /^za\s*\d+/i.test(lab) ? 'p' : /^obstanek/i.test(lab) ? 'o' : null;
        if (!kind || !isP(r[5]) || r.findIndex((c, i) => i > 5 && isP(c)) < 0) { if (kind === 'x') pend.push({ lab, time: String(r[1] || '') }); return; } /* tekme z neznanim parom (A1, B2 …) še ne obstajajo; križne si zapomnimo za namig o možnem nasprotniku */
        const bi = r.findIndex((c, i) => i > 5 && isP(c)), a = pid(r[5]), b = pid(r[bi]); let st = [], wa = 0, wb = 0, win = null, draw = false;
        if (kind === 'p') { const x = num(r[6]), y = num(r[9]); if (x != null && y != null && x !== y) { st = [[x, y]]; win = x > y ? a : b; } }
        else {
          [[6, 7], [8, 9], [10, 11]].forEach(([i, j]) => { const x = num(r[i]), y = num(r[j]); if (x != null && y != null && x !== y) { st.push([x, y]); if (x > y) wa++; else wb++; } });
          if (wa > 1 || wb > 1) win = wa > wb ? a : b; else if (cfg.draws.includes(lv) && kind === 'g' && wa === 1 && wb === 1) draw = true; else st = [];
        } /* prazna celica ni 0; nedokončana tekma ni rezultat */
        if (kind === 'g') { gid[grp].add(a); gid[grp].add(b); }
        const m = { id: t.id + '_' + k, tid: t.id, date, league: lg, grp, a, b, order: k++, time: String(r[1] || ''), court: /^\d(\/\d)?$/.test(String(r[3] || '').trim()) ? String(r[3]).trim() : '', sets: st, status: win || draw ? 'played' : 'scheduled', winner: win, draw, kind, lab }; ms.push(m); matches.push(m);
      });
      t.pending = pend; /* križne tekme z še neznanimi pari: [{ lab: '(A2):(B1)', time }] */
      /* podvojene skupinske tekme (isti par dvakrat v skupini, ena brez rezultata): obdrži odigrano, prazen duplikat zavrži */
      { const seen = new Map();
        ms.filter(x => x.kind === 'g').forEach(x => {
          const key = x.grp + '|' + [x.a, x.b].sort().join('|'), prev = seen.get(key);
          if (!prev) { seen.set(key, x); return; }
          const drop = prev.status === 'played' && x.status !== 'played' ? x : x.status === 'played' && prev.status !== 'played' ? prev : x.status !== 'played' ? x : null;
          if (!drop) return; /* obe odigrani: pustimo obe */
          if (drop === prev) seen.set(key, x);
          const i = ms.indexOf(drop); if (i >= 0) ms.splice(i, 1);
          const j = matches.indexOf(drop); if (j >= 0) matches.splice(j, 1);
        }); }
      t.groups = ['A', 'B'].map(g => ({ league: lg, grp: g, ids: [...gid[g]], ordered: null }));
      const size = cfg.teams(lv); /* nominalno število ekip v ligi (ob odpovedi jih je v tabeli lahko manj): izpadeta zadnji dve */
      const mv = r => lv > 1 && r <= 2 ? 'up' : lv < cfg.maxLv && (lv === 1 ? r >= 5 : r >= size - 1) ? 'down' : 'same', pm = ms.filter(m => m.kind === 'p' || m.kind === 'o');
      pm.filter(m => m.winner).forEach(m => { const l = m.winner === m.a ? m.b : m.a, n = m.kind === 'o' ? 3 : +/\d+/.exec(m.lab)[0], ln = m.kind === 'o' ? 5 : n + 1; t.results[m.winner] = { league: lg, rank: n, move: mv(n) }; t.results[l] = { league: lg, rank: ln, move: mv(ln) }; });
      /* končna razvrstitev iz preglednice ("KONČNA RAZVRSTITEV EKIP"): vrstni red imen = mesto; velja tudi ob odpovedi, ko tekme za to mesto ni */
      { const known = new Set([...gid.A, ...gid.B]);
        R.forEach((r, k) => {
          const h = r && r[2]; if (typeof h !== 'string' || !/KONČNA RAZVRSTITEV EKIP/i.test(h)) return;
          let rank = 0;
          for (let q = k + 1; q < R.length; q++) {
            const v = (R[q] || [])[2]; if (!isP(v)) break; rank++;
            const id = idOf(String(v).replace(/\(\s*odpoved\s*\)/i, ''));
            if (known.has(id)) t.results[id] = { league: lg, rank, move: mv(rank) };
          }
        }); }
      t.played = pm.length > 0 && pm.every(m => m.winner);
      /* razvrstitev v skupini iz preglednice: seznam pod naslovom "(TRENUTNA) RAZVRSTITEV V SKUPINI A/B" (Excel upošteva svoja pravila za enakost) */
      R.forEach((r, k) => (r || []).forEach((c, ci) => {
        const h = typeof c === 'string' && /RAZVRSTITEV V SKUPINI\s+([AB])\b/i.exec(c); if (!h) return;
        const ids = []; for (let q = k + 1; q < R.length; q++) { const v = (R[q] || [])[ci]; if (!isP(v)) break; ids.push(pid(v)); }
        const g = t.groups.find(z => z.grp === h[1].toUpperCase()); if (g && ids.length) g.ordered = ids;
      }));
      if (t.groups.some(g => g.ids.length)) tournaments.push(t);
    }));
    tournaments.sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : 0);
    return { pairs, tournaments, matches, cfg };
  }

  const api = { buildFromSheets, norm, SEX };
  if (typeof module !== 'undefined') module.exports = api; else root.LudusModel = api;
})(typeof window !== 'undefined' ? window : globalThis);
