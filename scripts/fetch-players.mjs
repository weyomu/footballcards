import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const SPARQL = 'https://query.wikidata.org/sparql';
const API = 'https://www.wikidata.org/w/api.php';
const HEADERS = { 'User-Agent': '100bcards-football/1.0 (local research)', Accept: 'application/sparql-results+json' };
const CACHE = new URL('./player-ids.json', import.meta.url);
const OUT = new URL('../src/data/players.js', import.meta.url);
const MIN_LINKS = 5;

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

async function getJson(url, headers, attempt = 0) {
  try {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(120000) });
    if (response.status === 429 || response.status >= 500) {
      if (attempt >= 8) throw new Error('HTTP ' + response.status);
      const retryAfter = Number(response.headers.get('retry-after'));
      const wait = (Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 12000 * (attempt + 1));
      console.log('wait', response.status, wait);
      await new Promise(resolve => setTimeout(resolve, wait));
      return getJson(url, headers, attempt + 1);
    }
    if (!response.ok) throw new Error('HTTP ' + response.status + ' ' + (await response.text()).slice(0, 200));
    return await response.json();
  } catch (error) {
    if (attempt >= 4) throw error;
    const wait = 2000 * (attempt + 1);
    console.log('retry', attempt + 1, error.message);
    await new Promise(resolve => setTimeout(resolve, wait));
    return getJson(url, headers, attempt + 1);
  }
}

async function sparql(query) {
  const data = await getJson(SPARQL + '?query=' + encodeURIComponent(query), HEADERS);
  return data.results.bindings;
}

function loadCache() {
  if (!existsSync(CACHE)) return {};
  return JSON.parse(readFileSync(CACHE, 'utf8'));
}

const cache = loadCache();
for (let year = 1840; year < 2020; year += 10) {
  const key = String(year);
  if (cache[key]) {
    console.log('cached', key, cache[key].length);
    continue;
  }
  console.log('fetch', key);
  const rows = await sparql(`SELECT ?item ?birth ?links WHERE {
    ?item wdt:P106 wd:Q937857 ; wdt:P569 ?birth ; wikibase:sitelinks ?links .
    FILTER(YEAR(?birth)>=${year} && YEAR(?birth)<${year + 10} && ?links>=${MIN_LINKS})
  }`);
  const people = new Map();
  for (const row of rows) {
    const id = row.item.value.split('/').pop();
    const links = Number(row.links.value);
    const prev = people.get(id);
    if (!prev || links > prev.links) people.set(id, { id, birth: row.birth.value, links });
  }
  cache[key] = [...people.values()];
  writeFileSync(CACHE, JSON.stringify(cache));
  console.log('saved', key, cache[key].length);
}

const byId = new Map();
for (const rows of Object.values(cache)) {
  for (const row of rows) {
    const prev = byId.get(row.id);
    if (!prev || row.links > prev.links) byId.set(row.id, row);
  }
}
console.log('unique', byId.size);

const KEEP = 12;
const ids = [...byId.values()].filter(row => row.links >= KEEP);
console.log('keep', ids.length);
const ROWS = new URL('./player-rows.json', import.meta.url);
let packed = [];
let done = new Set();
if (existsSync(ROWS)) {
  const saved = JSON.parse(readFileSync(ROWS, 'utf8'));
  packed = saved.packed || [];
  done = new Set(saved.done || []);
}
const pending = ids.filter(row => !done.has(row.id));
console.log('pending', pending.length);
await new Promise(resolve => setTimeout(resolve, 20000));
for (let i = 0; i < pending.length; i += 50) {
  if (i % 1000 === 0) console.log('entities', i, '/', pending.length);
  const slice = pending.slice(i, i + 50);
  const url = API + '?action=wbgetentities&format=json&maxlag=5&languages=zh|en&props=labels|claims&ids=' + slice.map(row => row.id).join('|');
  const data = await getJson(url, { 'User-Agent': HEADERS['User-Agent'] });
  for (const row of slice) {
    const entity = data.entities?.[row.id];
    done.add(row.id);
    if (!entity || entity.missing) continue;
    const zh = clean(entity.labels?.zh?.value);
    const en = clean(entity.labels?.en?.value);
    const name = /[一-鿿]/.test(zh) ? zh : en || zh;
    if (!name || name === row.id) continue;
    const birth = claimTime(entity, 'P569') || { y: Number(row.birth.slice(0, 4)), m: Number(row.birth.slice(5, 7)) || 1 };
    if (!birth.y || birth.y < 1800 || birth.y > 2015) continue;
    const death = claimTime(entity, 'P570');
    const pos = (entity.claims?.P413 ?? []).map(claim => claim.mainsnak?.datavalue?.value?.id).find(Boolean) || '';
    packed.push([name, en || name, birth.y, birth.m, death?.y || 0, claimId(entity, 'P27'), pos, row.links, claimId(entity, 'P21') === 'Q6581072' ? 1 : 0]);
  }
  if (i % 500 === 0) writeFileSync(ROWS, JSON.stringify({ done: [...done], packed }));
  await new Promise(resolve => setTimeout(resolve, 400));
}
writeFileSync(ROWS, JSON.stringify({ done: [...done], packed }));

function claimId(entity, pid) {
  return entity.claims?.[pid]?.[0]?.mainsnak?.datavalue?.value?.id || '';
}
function claimTime(entity, pid) {
  const time = entity.claims?.[pid]?.[0]?.mainsnak?.datavalue?.value?.time;
  if (!time) return null;
  const match = /^([+-]\d+)-(\d{2})-(\d{2})/.exec(time);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]) || 1 };
}
function clean(text) {
  return String(text || '').replace(/[\r\n\t]/g, ' ').replace(/"/g, '\\"').trim();
}
function positionCode(name) {
  if (/门将|守门|goalkeep/i.test(name)) return 1;
  if (/后卫|defender|full-back|centre-back|center-back|sweeper/i.test(name)) return 2;
  if (/中场|midfield/i.test(name)) return 3;
  if (/前锋|forward|striker|winger/i.test(name)) return 4;
  return 0;
}

const positionName = new Map();
const positionList = [...new Set(packed.map(row => row[6]).filter(Boolean))];
for (let i = 0; i < positionList.length; i += 40) {
  const chunk = positionList.slice(i, i + 40).join('|');
  const url = API + '?action=wbgetentities&format=json&languages=zh|en&props=labels&ids=' + chunk;
  const data = await getJson(url, { 'User-Agent': HEADERS['User-Agent'] });
  for (const [id, entity] of Object.entries(data.entities ?? {})) {
    positionName.set(id, (entity.labels?.zh?.value || '') + '|' + (entity.labels?.en?.value || ''));
  }
}
const countryIso = new Map();
const countryList = [...new Set(packed.map(row => row[5]).filter(Boolean))];
for (let i = 0; i < countryList.length; i += 40) {
  const chunk = countryList.slice(i, i + 40).join('|');
  const url = API + '?action=wbgetentities&format=json&props=claims&ids=' + chunk;
  const data = await getJson(url, { 'User-Agent': HEADERS['User-Agent'] });
  for (const [id, entity] of Object.entries(data.entities ?? {})) {
    const iso = entity.claims?.P298?.[0]?.mainsnak?.datavalue?.value;
    if (typeof iso === 'string' && /^[A-Z]{2}$/.test(iso)) countryIso.set(id, iso);
  }
  await new Promise(resolve => setTimeout(resolve, 200));
}

const players = packed.map(row => {
  const iso = countryIso.get(row[5]) || '';
  const pos = positionCode(positionName.get(row[6]) || '');
  return [row[0], row[1], row[2], row[3], row[4], iso, pos, row[7], row[8], GROUP[iso] ?? 5];
});
players.sort((a, b) => b[7] - a[7] || a[1].localeCompare(b[1]));
const body = players.map(row => JSON.stringify(row)).join(',\n');
writeFileSync(OUT, `/* Association football players with a birth date and at least ${KEEP} Wikidata sitelinks. Source: Wikidata, CC0. */\nexport const PLAYERS=[\n${body}\n];\n`);
console.log('wrote', players.length);
