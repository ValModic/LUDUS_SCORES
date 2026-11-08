// GitHub Actions: pridobi javno berljive Google preglednice in shrani podatke v data/sheets.json.
// GOOGLE_API_KEY je GitHub Actions secret; nikoli se ne zapiše v objavljeno datoteko.
const fs = require('node:fs/promises');
const path = require('node:path');
const API = 'https://sheets.googleapis.com/v4/spreadsheets';
const IDS_M = [
  '1QQPWH7mWrXT3Ps5hj54lgqTwiOK2XcDL6GjuTlIysSk',
  '1sme5933ryXPOz0WtMZi9EerWJIfTpMeGTkVLIihL97k',
  '1MkmzV9qkxEVx2uX-zlMdLhQSYCcST2YdOlTVieNriXE',
  '1i9ZybmQahRQLGwn8k07fx83JyQT46dR684n9318zXgI',
  '1Zm8WaBjK1eB6csZhS1A5hbrHM8ichMj0YpmKU-qe-SE',
  '1Xl62gC_dKISsLtHoEtLr2L_kwp-AwnwdvZNY9cA5reQ'
];
const IDS_Z = [
  '11otSPyAOsuVbLgpsEnytrbq1ee6822nPFsUHZK1X9mo',
  '1w6_Jq_6EOS7XT6hn4GFFvT0EHHJBJumJ10DWJmmr_to',
  '1lTxytVBmor4WI23Vga2XZXprPGS1V9c3KcaS0a_eXO8'
];
const IDS = [...IDS_M.map(id => [id, 'M']), ...IDS_Z.map(id => [id, 'Z'])];
const isRound = t => /\d+\.\s*KROG/i.test(t) && !/^(X\.|PRAZNO|TEST)/i.test(t);
const key = process.env.GOOGLE_API_KEY;
if (!key) throw Error('Manjka GitHub Actions secret GOOGLE_API_KEY.');

async function getJson(url) {
  const response = await fetch(url);
  const json = await response.json();
  if (!response.ok || json.error) throw Error(json.error?.message || `Google API HTTP ${response.status}`);
  return json;
}

async function main() {
  const docs = await Promise.all(IDS.map(async ([id, g]) => {
    const meta = await getJson(`${API}/${id}?fields=properties.title,sheets.properties.title&key=${encodeURIComponent(key)}`);
    const tabs = (meta.sheets || []).map(s => s.properties.title).filter(isRound);
    if (!tabs.length) throw Error(`V preglednici ${id} ni zavihkov za kroge.`);
    const query = new URLSearchParams();
    for (const tab of tabs) query.append('ranges', `'${tab.replace(/'/g, "''")}'`);
    query.set('key', key);
    const values = await getJson(`${API}/${id}/values:batchGet?${query.toString()}`);
    if (values.valueRanges?.length !== tabs.length) throw Error(`Neujemanje zavihkov v ${id}.`);
    return {id, g, title:meta.properties.title, tabs:values.valueRanges.map((range,i) => ({name:tabs[i],rows:range.values||[]}))};
  }));
  const out=path.join(process.cwd(),'data','sheets.json');
  await fs.mkdir(path.dirname(out),{recursive:true});
  // Datoteko prepišemo samo, če se je vsebina preglednic spremenila (ali je stara > 30 min),
  // sicer bi workflow, ki teče vsakih nekaj minut, brez potrebe delal commit ob vsakem branju.
  let prev=null;try{prev=JSON.parse(await fs.readFile(out,'utf8'))}catch(e){}
  const same=prev&&JSON.stringify(prev.docs)===JSON.stringify(docs),fresh=prev&&Date.now()-Date.parse(prev.fetchedAt)<30*60000;
  if(same&&fresh){console.log('Brez sprememb.');return}
  await fs.writeFile(out,JSON.stringify({fetchedAt:new Date().toISOString(),docs}));
  console.log(`Posodobljenih ${docs.length} preglednic in ${docs.reduce((n,d)=>n+d.tabs.length,0)} zavihkov.`);
}
main().catch(err=>{console.error(err.message);process.exitCode=1});
