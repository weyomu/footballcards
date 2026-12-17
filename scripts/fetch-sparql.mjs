import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const SPARQL = 'https://query.wikidata.org/sparql';
const HEADERS = { 'User-Agent': '100bcards-football/1.0 (local research)', Accept: 'application/sparql-results+json' };
const KEEP = 12;
const BATCH = 60;
const PARALLEL = 1;
const CACHE = new URL('./player-ids.json', import.meta.url);
const ROWS = new URL('./player-sparql.json', import.meta.url);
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

const LEGACY = {
  Q21:'GB', Q22:'GB', Q25:'GB', Q26:'GB', Q145:'GB',
  Q15180:'RU', Q34266:'RU', Q139319:'RU',
  Q36704:'RS', Q838261:'RS', Q403:'RS', Q37024:'RS',
  Q241:'CU', Q30:'US', Q16:'CA', Q155:'BR', Q414:'AR', Q96:'MX', Q77:'UY', Q298:'CL', Q739:'CO', Q419:'PE', Q736:'EC', Q717:'VE', Q733:'PY', Q750:'BO',
  Q142:'FR', Q183:'DE', Q38:'IT', Q29:'ES', Q45:'PT', Q55:'NL', Q31:'BE', Q39:'CH', Q40:'AT', Q34:'SE', Q20:'NO', Q35:'DK', Q33:'FI', Q189:'IS', Q27:'IE',
  Q36:'PL', Q213:'CZ', Q214:'SK', Q28:'HU', Q218:'RO', Q219:'BG', Q41:'GR', Q224:'HR', Q215:'SI', Q225:'BA', Q236:'ME', Q221:'MK', Q222:'AL',
  Q159:'RU', Q212:'UA', Q184:'BY', Q37:'LT', Q211:'LV', Q191:'EE', Q217:'MD', Q32:'LU',
  Q17:'JP', Q148:'CN', Q865:'TW', Q884:'KR', Q423:'KP', Q408:'AU', Q664:'NZ', Q43:'TR',
  Q801:'IL', Q794:'IR', Q796:'IQ', Q851:'SA', Q878:'AE', Q846:'QA', Q817:'KW',
  Q79:'EG', Q1028:'MA', Q262:'DZ', Q948:'TN', Q1033:'NG', Q117:'GH', Q114:'KE', Q258:'ZA', Q1008:'CI', Q1009:'CM', Q1041:'SN',
  Q252:'ID', Q833:'MY', Q334:'SG', Q869:'TH', Q881:'VN', Q928:'PH', Q819:'LA', Q424:'KH', Q836:'MM',
  Q33946:'CZ',
  Q16957:'DE', Q713750:'DE', Q43287:'DE', Q41304:'DE', Q7318:'DE',
  Q28513:'AT', Q29999:'NL', Q756617:'DK', Q172579:'IT', Q889:'TR', Q2525862:'CD',
};

async function getJson(url, attempt = 0) {
  try {
    const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(90000) });
    if (response.status === 429 || response.status >= 500) {
      if (attempt >= 6) throw new Error('HTTP ' + response.status);
      const retryAfter = Number(response.headers.get('retry-after'));
      const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 8000 * (attempt + 1);
      console.log('wait', response.status, wait);
      await new Promise(resolve => setTimeout(resolve, wait));
      return getJson(url, attempt + 1);
    }
    if (!response.ok) throw new Error('HTTP ' + response.status + ' ' + (await response.text()).slice(0, 180));
    return await response.json();
  } catch (error) {
    if (attempt >= 4) throw error;
    console.log('retry', attempt + 1, error.message);
    await new Promise(resolve => setTimeout(resolve, 2000 * (attempt + 1)));
    return getJson(url, attempt + 1);
  }
}

async function sparql(query) {
  const data = await getJson(SPARQL + '?query=' + encodeURIComponent(query));
  return data.results.bindings;
}

function clean(text) {
  return String(text || '').replace(/[\r\n\t]/g, ' ').trim();
}

function qidOf(value) {
  return value ? value.split('/').pop() : '';
}

function yearMonth(value) {
  if (!value) return null;
  const match = /^([+-]?\d+)-(\d{2})/.exec(value);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]) || 1 };
}

function positionCode(name) {
  if (/门将|守门|goalkeep/i.test(name)) return 1;
  if (/后卫|defender|full-back|centre-back|center-back|sweeper/i.test(name)) return 2;
  if (/中场|midfield/i.test(name)) return 3;
  if (/前锋|forward|striker|winger/i.test(name)) return 4;
  return 0;
}

const cache = JSON.parse(readFileSync(CACHE, 'utf8'));
const byId = new Map();
for (const rows of Object.values(cache)) {
  for (const row of rows) {
    const prev = byId.get(row.id);
    if (!prev || row.links > prev.links) byId.set(row.id, row);
  }
}
const ids = [...byId.values()].filter(row => row.links >= KEEP);
let packed = [];
let done = new Set();
if (existsSync(ROWS)) {
  const saved = JSON.parse(readFileSync(ROWS, 'utf8'));
  packed = saved.packed || [];
  done = new Set(saved.done || []);
}
const pending = ids.filter(row => !done.has(row.id)).sort((a, b) => b.links - a.links || a.id.localeCompare(b.id));
console.log('keep', ids.length, 'pending', pending.length);

function queryFor(slice) {
  const values = slice.map(row => 'wd:' + row.id).join(' ');
  return `SELECT ?item ?zh ?en (SAMPLE(?birth) AS ?b) (SAMPLE(?death) AS ?d) (SAMPLE(?country) AS ?c) (SAMPLE(?sex) AS ?s) (SAMPLE(?pos) AS ?p) WHERE {
    VALUES ?item { ${values} }
    OPTIONAL { ?item rdfs:label ?zh FILTER(LANG(?zh)="zh") }
    OPTIONAL { ?item rdfs:label ?en FILTER(LANG(?en)="en") }
    OPTIONAL { ?item wdt:P569 ?birth }
    OPTIONAL { ?item wdt:P570 ?death }
    OPTIONAL { ?item wdt:P27 ?country }
    OPTIONAL { ?item wdt:P21 ?sex }
    OPTIONAL { ?item wdt:P413 ?pos }
  } GROUP BY ?item ?zh ?en`;
}

async function fetchSlice(slice, depth = 0) {
  try {
    return await sparql(queryFor(slice));
  } catch (error) {
    if (slice.length <= 8 || depth >= 4) throw error;
    console.log('split', slice.length, error.message);
    const mid = Math.ceil(slice.length / 2);
    const left = await fetchSlice(slice.slice(0, mid), depth + 1);
    const right = await fetchSlice(slice.slice(mid), depth + 1);
    return left.concat(right);
  }
}

const linkOf = new Map(ids.map(row => [row.id, row.links]));
const birthOf = new Map(ids.map(row => [row.id, row.birth]));
const isoCache = new Map();
const posCache = new Map();
await publish();
if (process.argv.includes('--publish')) process.exit(0);

for (let i = 0; i < pending.length; i += BATCH * PARALLEL) {
  const slices = [];
  for (let p = 0; p < PARALLEL; p++) {
    const start = i + p * BATCH;
    if (start < pending.length) slices.push(pending.slice(start, start + BATCH));
  }
  const started = Date.now();
  const rows = (await Promise.all(slices.map(slice => fetchSlice(slice)))).flat();
  const grouped = new Map();
  for (const row of rows) {
    const id = qidOf(row.item.value);
    const zh = clean(row.zh?.value);
    const en = clean(row.en?.value);
    const prev = grouped.get(id);
    const chinese = /[一-鿿]/.test(zh) ? zh : (prev && /[一-鿿]/.test(prev.name) ? prev.name : '');
    const english = en || (prev?.en && !/[一-鿿]/.test(prev.en) ? prev.en : '');
    const name = chinese || english || zh;
    if (!name) continue;
    grouped.set(id, {
      name, en: english || name, zh,
      birth: yearMonth(row.b?.value) || prev?.birth,
      death: yearMonth(row.d?.value) || prev?.death,
      country: qidOf(row.c?.value) || prev?.country,
      sex: qidOf(row.s?.value) || prev?.sex,
      pos: qidOf(row.p?.value) || prev?.pos,
    });
  }
  for (const row of slices.flat()) {
    done.add(row.id);
    const item = grouped.get(row.id);
    if (!item?.name || item.name === row.id) continue;
    const fallback = yearMonth(birthOf.get(row.id));
    const birth = item.birth || fallback;
    if (!birth?.y || birth.y < 1800 || birth.y > 2015) continue;
    packed.push([item.name, item.en || item.name, birth.y, birth.m, item.death?.y || 0, item.country, item.pos, linkOf.get(row.id) || row.links, item.sex === 'Q6581072' ? 1 : 0]);
  }
  if (i % (BATCH * PARALLEL * 4) === 0) writeFileSync(ROWS, JSON.stringify({ done: [...done], packed }));
  console.log('batch', Math.min(i + slices.length * BATCH, pending.length), '/', pending.length, 'rows', packed.length, 'ms', Date.now() - started);
  await new Promise(resolve => setTimeout(resolve, 1800));
  if ((i / BATCH) % 10 === 9) await publish();
}
writeFileSync(ROWS, JSON.stringify({ done: [...done], packed }));
await publish();

async function labels(list, select) {
  const found = new Map();
  for (let i = 0; i < list.length; i += 80) {
    const chunk = list.slice(i, i + 80);
    const values = chunk.map(id => 'wd:' + id).join(' ');
    const rows = await sparql(`SELECT ?item ${select} WHERE { VALUES ?item { ${values} } ${select.includes('?iso') ? 'OPTIONAL { ?item wdt:P297 ?iso }' : 'OPTIONAL { ?item rdfs:label ?zh FILTER(LANG(?zh)="zh") } OPTIONAL { ?item rdfs:label ?en FILTER(LANG(?en)="en") }'} }`);
    for (const row of rows) {
      const id = qidOf(row.item.value);
      if (row.iso?.value && /^[A-Z]{2}$/.test(row.iso.value)) found.set(id, row.iso.value);
      else if (!found.has(id)) found.set(id, clean(row.zh?.value) + '|' + clean(row.en?.value));
    }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  return found;
}

async function publish() {
  const countries = [...new Set(packed.map(row => row[5]).filter(id => id && !isoCache.has(id)))];
  const positions = [...new Set(packed.map(row => row[6]).filter(id => id && !posCache.has(id)))];
  if (countries.length) {
    const found = await labels(countries, '?iso');
    for (const id of countries) {
      const value = found.get(id);
      isoCache.set(id, typeof value === 'string' && /^[A-Z]{2}$/.test(value) ? value : '');
    }
  }
  if (positions.length) {
    const found = await labels(positions, '?zh ?en');
    for (const id of positions) posCache.set(id, typeof found.get(id) === 'string' ? found.get(id) : '');
  }
  const missed = new Map();
  const players = packed.map(row => {
    const iso = isoCache.get(row[5]) || LEGACY[row[5]] || '';
    if (!iso && row[5]) missed.set(row[5], (missed.get(row[5]) || 0) + 1);
    const pos = positionCode(posCache.get(row[6]) || '');
    return [row[0], row[1], row[2], row[3], row[4], iso, pos, row[7], row[8], GROUP[iso] ?? 5];
  });
  players.sort((a, b) => b[7] - a[7] || String(a[1]).localeCompare(String(b[1])));
  console.log('unmapped', [...missed.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(entry => entry.join(':')).join(' '));
  console.log('top', players.slice(0, 6).map(row => row[0] + '/' + row[1]).join(', '));
  const body = players.map(row => JSON.stringify(row)).join(',\n');
  writeFileSync(OUT, `/* Association football players with a birth date and at least ${KEEP} Wikidata sitelinks. Source: Wikidata, CC0. */\nexport const PLAYERS=[\n${body}\n];\n`);
  console.log('wrote', players.length);
}
