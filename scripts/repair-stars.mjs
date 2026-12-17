import { readFileSync, writeFileSync } from 'node:fs';

const SPARQL = 'https://query.wikidata.org/sparql';
const HEADERS = { 'User-Agent': '100bcards-football/1.0 (local research)', Accept: 'application/sparql-results+json' };
const OUT = new URL('../src/data/players.js', import.meta.url);
const GROUP = {
  KE:0,ET:0,TZ:0,UG:0,RW:0,BI:0,SO:0,ER:0,DJ:0,SS:0,ZA:0,ZW:0,ZM:0,MW:0,MZ:0,AO:0,NA:0,BW:0,LS:0,SZ:0,MG:0,MU:0,SC:0,
  SA:1,IR:1,IQ:1,TR:1,AE:1,QA:1,KW:1,BH:1,OM:1,YE:1,JO:1,SY:1,LB:1,PS:1,IL:1,AF:1,CY:1,GE:1,AM:1,AZ:1,
  IN:2,PK:2,BD:2,LK:2,NP:2,BT:2,MV:2,
  CN:3,TW:3,HK:3,MO:3,
  JP:4,KR:4,KP:4,MN:4,
  GB:5,FR:5,DE:5,IT:5,ES:5,PT:5,NL:5,BE:5,CH:5,AT:5,SE:5,NO:5,DK:5,FI:5,IS:5,IE:5,PL:5,CZ:5,SK:5,HU:5,RO:5,BG:5,GR:5,HR:5,RS:5,SI:5,BA:5,ME:5,MK:5,AL:5,XK:5,UA:5,BY:5,RU:5,LT:5,LV:5,EE:5,MD:5,LU:5,MT:5,AD:5,MC:5,LI:5,SM:5,VA:5,FO:5,
  EG:6,MA:6,DZ:6,TN:6,LY:6,SD:6,MR:6,
  US:7,CA:7,MX:7,BR:7,AR:7,UY:7,CL:7,CO:7,PE:7,EC:7,VE:7,PY:7,BO:7,CR:7,PA:7,GT:7,HN:7,SV:7,NI:7,CU:7,JM:7,HT:7,DO:7,TT:7,BS:7,BZ:7,GY:7,SR:7,GF:7,
  TH:8,VN:8,ID:8,MY:8,SG:8,PH:8,KH:8,LA:8,MM:8,BN:8,TL:8,
  AU:9,NZ:9,FJ:9,PG:9,WS:9,TO:9,SB:9,VU:9,NC:9,PF:9,
  NG:10,GH:10,CI:10,SN:10,CM:10,ML:10,BF:10,GN:10,NE:10,TG:10,BJ:10,GM:10,GW:10,SL:10,LR:10,GA:10,CG:10,CD:10,CF:10,TD:10,GQ:10,
};

function positionCode(name) {
  if (/门将|守门|goalkeep/i.test(name)) return 1;
  if (/后卫|defender|full-back|centre-back|center-back|sweeper/i.test(name)) return 2;
  if (/中场|midfield/i.test(name)) return 3;
  if (/前锋|forward|striker|winger/i.test(name)) return 4;
  return 0;
}

async function sparql(query) {
  const response = await fetch(SPARQL + '?query=' + encodeURIComponent(query), { headers: HEADERS, signal: AbortSignal.timeout(90000) });
  if (!response.ok) throw new Error('HTTP ' + response.status + ' ' + (await response.text()).slice(0, 180));
  return (await response.json()).results.bindings;
}

const text = readFileSync(OUT, 'utf8');
const players = JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1));
const cache = JSON.parse(readFileSync(new URL('./player-ids.json', import.meta.url), 'utf8'));
const idsByKey = new Map();
for (const rows of Object.values(cache)) {
  for (const row of rows) {
    if (row.links < 12) continue;
    const match = /^([+-]?\d+)-(\d{2})/.exec(row.birth);
    if (!match) continue;
    const key = `${row.links}|${Number(match[1])}|${Number(match[2])}`;
    const list = idsByKey.get(key) || [];
    list.push(row.id);
    idsByKey.set(key, list);
  }
}

const targets = players.filter(row => row[7] >= 70 || (/[\u4e00-\u9fff]/.test(row[1]) && !/[A-Za-z]/.test(row[1])));
const wanted = new Map();
for (const row of targets) {
  const ids = idsByKey.get(`${row[7]}|${row[2]}|${row[3]}`) || [];
  for (const id of ids) {
    const list = wanted.get(id) || [];
    list.push(row);
    wanted.set(id, list);
  }
}
const qids = [...wanted.keys()];
console.log('targets', targets.length, 'qids', qids.length);
const found = new Map();
for (let i = 0; i < qids.length; i += 40) {
  const values = qids.slice(i, i + 40).map(id => 'wd:' + id).join(' ');
  const rows = await sparql(`SELECT ?item ?zh ?en ?iso ?poszh ?posen WHERE {
    VALUES ?item { ${values} }
    OPTIONAL { ?item rdfs:label ?zh FILTER(LANG(?zh)="zh") }
    OPTIONAL { ?item rdfs:label ?en FILTER(LANG(?en)="en" || LANG(?en)="mul") }
    OPTIONAL { ?item wdt:P1532 ?sport. OPTIONAL { ?sport wdt:P297 ?iso } }
    OPTIONAL { ?item wdt:P413 ?pos.
      OPTIONAL { ?pos rdfs:label ?poszh FILTER(LANG(?poszh)="zh") }
      OPTIONAL { ?pos rdfs:label ?posen FILTER(LANG(?posen)="en") }
    }
  }`);
  for (const row of rows) {
    const id = row.item.value.split('/').pop();
    const item = found.get(id) || { zh: '', en: '', iso: '', positions: new Set() };
    if (row.zh?.value && /[\u4e00-\u9fff]/.test(row.zh.value)) item.zh = row.zh.value;
    if (row.en?.value && /[A-Za-z]/.test(row.en.value) && (!item.en || row.en['xml:lang'] === 'en')) item.en = row.en.value;
    if (row.iso?.value && /^[A-Z]{2}$/.test(row.iso.value)) item.iso = row.iso.value;
    const code = positionCode((row.poszh?.value || '') + '|' + (row.posen?.value || ''));
    if (code) item.positions.add(code);
    found.set(id, item);
  }
  console.log('queried', Math.min(i + 40, qids.length));
  await new Promise(resolve => setTimeout(resolve, 300));
}

let names = 0;
let countries = 0;
let positions = 0;
for (const [id, item] of found) {
  const rows = wanted.get(id) || [];
  const row = rows.find(candidate => item.zh && candidate[0] === item.zh);
  if (!row) continue;
  if (item.en && row[1] !== item.en) { row[1] = item.en; names++; }
  if (item.iso && row[5] !== item.iso) { row[5] = item.iso; row[9] = GROUP[item.iso] ?? 5; countries++; }
  if (item.positions.size === 1) {
    const code = [...item.positions][0];
    if (row[6] !== code) { row[6] = code; positions++; }
  }
}
const messi = players.find(row => row[0] === '利昂内尔·梅西');
console.log({ names, countries, positions, messi });
players.sort((a, b) => b[7] - a[7] || String(a[1]).localeCompare(String(b[1])));
const body = players.map(row => JSON.stringify(row)).join(',\n');
writeFileSync(OUT, `/* Association football players with a birth date and at least 12 Wikidata sitelinks. Source: Wikidata, CC0. */\nexport const PLAYERS=[\n${body}\n];\n`);
console.log('rewrote', players.length);
