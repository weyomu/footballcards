import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { PLAYERS } from '../src/data/players.js';

const SPARQL = 'https://query.wikidata.org/sparql';
function sparql(query, attempt = 0) {
  const result = spawnSync('curl.exe', [
    '-sS', '--max-time', '100',
    '-A', '100bcards-football/1.0 (local research)',
    '-H', 'Accept: application/sparql-results+json',
    '--data-urlencode', 'query=' + query,
    SPARQL,
  ], { encoding: 'utf8', maxBuffer: 80 * 1024 * 1024 });
  if (result.status !== 0 || !result.stdout.trim()) {
    const message = (result.stderr || result.stdout || 'curl failed').slice(0, 240);
    if (attempt >= 4) throw new Error(message);
    console.log('retry', attempt + 1, message);
    spawnSync('powershell', ['-Command', `Start-Sleep -Seconds ${3 * (attempt + 1)}`]);
    return sparql(query, attempt + 1);
  }
  try { return JSON.parse(result.stdout).results.bindings; }
  catch {
    if (attempt >= 4) throw new Error(result.stdout.slice(0, 240));
    console.log('retry parse', attempt + 1);
    spawnSync('powershell', ['-Command', `Start-Sleep -Seconds ${3 * (attempt + 1)}`]);
    return sparql(query, attempt + 1);
  }
}

const bands = [[100, 1000], [70, 99], [55, 69], [45, 54], [38, 44], [33, 37], [30, 32]];
const cacheFile = new URL('./pro-wiki.json', import.meta.url);
const wiki = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf8')) : [];
const cached = new Set(wiki.map(row => row.band));
for (const [low, high] of bands) {
  const band = low + '-' + high;
  if (cached.has(band)) { console.log('cached', band); continue; }
  console.log('band', band);
  const rows = sparql(`SELECT ?item ?y ?links (SAMPLE(?en) AS ?name) (SAMPLE(?desc) AS ?d) (SAMPLE(?zhdesc) AS ?zd) WHERE {
    ?item wdt:P106 wd:Q937857 ; wdt:P569 ?birth ; wikibase:sitelinks ?links .
    FILTER(?links >= ${low} && ?links <= ${high})
    BIND(YEAR(?birth) AS ?y)
    OPTIONAL { ?item rdfs:label ?en FILTER(LANG(?en)="en") }
    OPTIONAL { ?item schema:description ?desc FILTER(LANG(?desc)="en") }
    OPTIONAL { ?item schema:description ?zhdesc FILTER(LANG(?zhdesc)="zh") }
  } GROUP BY ?item ?y ?links`);
  let skipped = 0;
  for (const row of rows) {
    if (!row.item?.value || !row.y?.value || !row.links?.value) { skipped++; continue; }
    wiki.push({
      band,
      y: Number(row.y.value),
      links: Number(row.links.value),
      name: row.name?.value || '',
      desc: [row.d?.value || '', row.zd?.value || ''].filter(Boolean).join(' / '),
    });
  }
  console.log(' rows', rows.length, 'skipped', skipped);
  writeFileSync(cacheFile, JSON.stringify(wiki));
  spawnSync('powershell', ['-Command', 'Start-Sleep -Seconds 1']);
}

const norm = text => String(text || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ').trim();
const byKey = new Map();
for (const row of wiki) {
  const key = norm(row.name) + '|' + row.y;
  if (!byKey.has(key)) byKey.set(key, []);
  byKey.get(key).push(row);
}
const playerWord = /footballer|soccer player|football player|association football|goalkeeper|former player|former soccer|striker|midfielder|defender|足球运动|足球運動|足球运动员|足球員|前足球/;
const other = /philosopher|physicist|prime minister|novelist|journalist|reporter|actor|actress|singer|politician|president|cyclist|ski jumper|sculptor|referee|administrator|tycoon|businessman|conspiracy|kickboxer|film producer|economist|scientist|writer|author|poet|lawyer|monarch|emperor|tennis|hockey|basketball|athlete|olympian|humorist|presenter|director|producer/i;
const top = 5570;
let flagged = 0;
for (let i = 0; i < top; i++) {
  const row = PLAYERS[i];
  const hits = byKey.get(norm(row[1]) + '|' + row[2]) || [];
  if (!hits.length) continue;
  const desc = hits[0].desc || '';
  if (playerWord.test(desc)) continue;
  if (!other.test(desc) && /football|soccer|足球|教练|教練|manager|coach/i.test(desc)) continue;
  if (!desc) continue;
  if (!other.test(desc) && !/football|soccer|足球/i.test(desc)) {
    flagged++;
    console.log((i + 1) + '\t' + (i < 70 ? 'UR' : i < 570 ? 'SSR' : 'SR') + '\t' + row[0] + '\t' + row[1] + '\t' + desc);
    continue;
  }
  if (other.test(desc)) {
    flagged++;
    console.log((i + 1) + '\t' + (i < 70 ? 'UR' : i < 570 ? 'SSR' : 'SR') + '\t' + row[0] + '\t' + row[1] + '\t' + desc);
  }
}
console.log('flagged', flagged, 'of', top);
