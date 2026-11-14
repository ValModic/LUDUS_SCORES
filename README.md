# LUDUS Scores

Spletna aplikacija za rezultate in statistiko lige LUDUS v odbojki na mivki (moški in ženske). Podatki se berejo iz Google Sheets in shranjujejo v `data/sheets.json`.

## Kaj je novega
- **Domov = turnirski dan.** Pokaže današnji dan (ali najbližji prihodnji): tekme, ki so odigrane, tekme, ki še čakajo, napredek turnirja (skupinski del → izločilni del → zaključeno), lestvici skupin A/B in filter »Moj par«.
- Trak turnirskih dni za pregled drugih krogov.
- Svetla in temna tema, oblikovano najprej za telefon.
- Pari (iskanje + profil s statistiko, Elo, formo, grafi), Primerjava, Elo lestvica.
- Povezave: `#/`, `#/pari`, `#/par/<id>`, `#/primerjava`, `#/elo`.

## Struktura
- `index.html`, `css/style.css`, `js/app.js` (prikaz), `js/stats.js` (statistika, lestvice, napredek), `js/model.js` (razčlenjevalnik preglednic), `js/elo.js` (Elo, nespremenjen).
- `scripts/update-sheets.js` + `.github/workflows/update-sheets.yml` + `data/sheets.json`: nespremenjeno prenesena iz starega projekta.
- `scripts/dev-server.js`: lokalni strežnik (`node scripts/dev-server.js`, nato http://localhost:5173).

## Objava
1. Nov GitHub repozitorij, vsebino te mape potisni v vejo `main`.
2. Settings > Secrets and variables > Actions: dodaj `GOOGLE_API_KEY` (isti ključ kot v starem projektu; v kodi ga ni).
3. Settings > Actions > General > Workflow permissions: Read and write.
4. Actions > **Posodobi rezultate LUDUS** > Run workflow.
5. Settings > Pages: veja `main`, mapa `/ (root)`.

## Preizkus drugega dneva
Dodaj `?date=2026-11-01` v naslov, da aplikacija misli, da je ta datum »danes«.

## Opombe
- Ure tekem in igrišča so v preglednicah le za nekatere lige (6. liga nima ur). Aplikacija ne ve, ali tekma res teče: prva neodigrana tekma dneva je označena »Naslednja« (po razporedu, ne potrdilo, da se igra), tekme z minulo uro brez rezultata »Čaka rezultat«.
- Izločilne tekme se pojavijo, ko so v preglednici znani pari.

## Moški / ženske (v3)

V glavi je preklop **M / Ž** (izbira se zapomni). `data/sheets.json` vsebuje preglednice obeh kategorij (`g: "M"` / `"Z"`); skripta `scripts/update-sheets.js` bere vse (6 moških, 3 ženske). Pravila kategorij so v `js/model.js` (`SEX`): ženske imajo 3 lige, v 2. in 3. ligi so skupinske tekme na 2 seta (1:1 = neodločeno), 2. liga ima 10 ekip na podliga (izpadeta zadnji dve), 3. liga je najnižja (brez izpada).

## Posodabljanje podatkov (Cloudflare Worker)

Stran gostuje kot Cloudflare Worker s statičnimi datotekami. `src/worker.js` odgovarja na `/api/sheets` (bere Google preglednice, rezultat je največ 15 do 60 s star), vse ostalo streže statična stran. Ključ `GOOGLE_API_KEY` je skrivnost v nastavitvah Workerja (Settings → Variables and Secrets, tip Secret), ne v kodi. Če funkcija ni dosegljiva, aplikacija uporabi rezervno datoteko `data/sheets.json`.

Nastavitve gradnje v Cloudflare: *Build command* `mkdir -p public && cp -r index.html css js icons data manifest.webmanifest sw.js public/`, *Deploy command* `npx wrangler deploy`. Ime v `wrangler.jsonc` mora biti enako imenu projekta. GitHub Actions ni več potreben.

## Televizija (`/tv`)

Stran `tv/` je pregled za televizijo v dvorani (naslov `…/LUDUS_SCORES/tv/`). V aplikaciji ni povezave nanjo. Prikazuje samo današnje turnirje: zaslon **Pregled igrišč** (30 s) in zaslon **Tabele skupin** (15 s), spodaj stalno trak zadnjih rezultatov in QR koda, ki vodi na LUDUS Scores. Podatke bere z istega Workerja kot aplikacija vsakih 20 s. Za preizkus: `?date=2026-11-15` (drug dan), `?screen=courts` ali `?screen=tables` (zaklenjen zaslon). QR knjižnica `tv/qrcode.js` (qrcode-generator, MIT, Kazuhiko Arase) je shranjena lokalno.
