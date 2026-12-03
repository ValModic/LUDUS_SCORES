/* Logika obvestil: iz današnjih tekem izračuna, komu in kdaj sporočiti, da je na vrsti.
   Čista funkcija brez omrežja, da jo je mogoče preizkusiti z data/sheets.json.
   Vrsta na igrišču: neodigrane tekme z igriščem, po uri (nato po vrstnem redu v preglednici).
   Prva v vrsti = "na vrsti" (n0), druga = "kmalu na vrsti" (n1). Vrsta velja posebej za moške in ženske. */
export const LEAD = { n0: 45, n1: 60 }; /* obvestilo najprej toliko minut pred uro tekme (da jutranja priprava preglednice ne sproži obvestil) */
const mins = s => { const m = /(\d{1,2})[:.](\d{2})/.exec(String(s || '')); return m ? +m[1] * 60 + +m[2] : null; };

/* matches: tekme enega dne [{ sex, a, b, time, court, order, status, names }]; now: minute od polnoči */
export function computeEvents(matches, now) {
  const queues = {}, ev = new Map();
  const todo = matches.filter(m => m.status !== 'played' && m.court);
  todo.forEach(m => m.court.split('/').forEach(c => { const k = m.sex + ':' + c; (queues[k] = queues[k] || []).push(m); }));
  Object.keys(queues).forEach(k => {
    queues[k].sort((x, y) => (mins(x.time) ?? 9999) - (mins(y.time) ?? 9999) || x.order - y.order);
    queues[k].slice(0, 2).forEach((m, i) => {
      const t = mins(m.time), type = i === 0 ? 'n0' : 'n1';
      if (t != null && now < t - LEAD[type]) return;
      const key = `${m.sex}:${m.a}:${m.b}`, old = ev.get(key);
      if (old && old.type === 'n0') return; /* n0 prekrije n1 (tekma je na dveh igriščih) */
      ev.set(key, { type, sex: m.sex, a: m.a, b: m.b, court: m.court, time: m.time, names: m.names });
    });
  });
  return { queues: Object.fromEntries(Object.entries(queues).map(([k, l]) => [k, l.map(m => `${m.time} ${m.names[0]} : ${m.names[1]}`)])), events: [...ev.values()] };
}

/* mine: 0 ali 1 = ta par je "moj par" naročnika (besedilo "ti"); -1 = nevtralno (prijatelj ali drug par) */
export function message(e, mine = -1) {
  const pair = e.names[0] + ' : ' + e.names[1];
  if (mine >= 0) {
    const opp = e.names[1 - mine];
    return e.type === 'n0'
      ? { title: `Igraš! Igrišče ${e.court}`, body: `Tvoja tekma proti ${opp} je na vrsti. Pojdi na igrišče ${e.court}.` }
      : { title: `Kmalu igraš · igrišče ${e.court}`, body: `Proti ${opp}. Pred vami je še ena tekma.` };
  }
  return e.type === 'n0'
    ? { title: `Na vrsti sta · igrišče ${e.court}`, body: `${pair}. Čas je za igrišče ${e.court}.` }
    : { title: `Kmalu na vrsti · igrišče ${e.court}`, body: `${pair}. Pred njima je še ena tekma.` };
}
