// Explore Deezer (API publique, sans clé) pour constituer une très grande base d'artistes avec leur nombre de fans.
// Départ : les artistes de data/artists.json + les classements par genre. Ensuite, de proche en proche
// via les « artistes similaires » (20 par artiste), jusqu'à TARGET artistes.
// Reprise automatique : l'état est sauvé dans tools/.cache/deezer-crawl.json.
// Usage : node tools/crawl-deezer.mjs [TARGET=400000] [MAX_REQUESTS=Infinity]
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = join(root, 'tools', '.cache');
const statePath = join(cacheDir, 'deezer-crawl.json');
const TARGET = Number(process.argv[2] || 400000);
const MAX_REQUESTS = Number(process.argv[3] || Infinity);
const EXPAND_MIN_FANS = 300; // en dessous, on garde l'artiste mais on n'explore pas ses voisins
const CONCURRENCY = 4;
const MIN_INTERVAL_MS = 120; // ~8 requêtes/s, sous la limite Deezer (50 / 5 s)

const GENRES = {
  132: 'pop', 116: 'rap', 152: 'rock', 113: 'electro', 165: 'rnb', 85: 'indie', 106: 'electro',
  466: 'folk', 144: 'reggae', 129: 'jazz', 98: 'classique', 464: 'metal', 169: 'soul', 2: 'afro',
  16: 'monde', 153: 'blues', 75: 'monde', 81: 'monde', 197: 'latino',
};

function keyOf(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, '');
}

// ---------- État ----------
mkdirSync(cacheDir, { recursive: true });
const state = existsSync(statePath)
  ? JSON.parse(readFileSync(statePath, 'utf8'))
  : { artists: {}, queue: [], seededNames: 0, seededCharts: false, requests: 0 };
const queued = new Set(state.queue);
const expanded = new Set(state.expanded || []);

function save() {
  state.expanded = [...expanded];
  state.queue = [...queued].filter((id) => !expanded.has(id));
  writeFileSync(`${statePath}.tmp`, JSON.stringify(state));
  renameSync(`${statePath}.tmp`, statePath);
}

function add(a, genre) {
  if (!a || !a.id || !a.name) return;
  const id = String(a.id);
  if (!state.artists[id]) state.artists[id] = [a.name, Number(a.nb_fan) || 0, genre || ''];
  else if (genre && !state.artists[id][2]) state.artists[id][2] = genre;
  if ((Number(a.nb_fan) || 0) >= EXPAND_MIN_FANS && !expanded.has(id)) queued.add(id);
}

// ---------- Requêtes limitées ----------
let last = 0;
let requests = 0;
async function api(path) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const wait = Math.max(0, last + MIN_INTERVAL_MS - Date.now());
    last = Date.now() + wait;
    if (wait) await new Promise((r) => setTimeout(r, wait));
    requests += 1;
    state.requests += 1;
    try {
      const res = await fetch(`https://api.deezer.com${path}`);
      const body = await res.json();
      if (body && body.error) {
        if (body.error.code === 4) {
          await new Promise((r) => setTimeout(r, 5000)); // quota dépassé : on patiente
          continue;
        }
        return null;
      }
      return body;
    } catch {
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
  return null;
}

async function pool(items, worker) {
  let i = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (i < items.length && requests < MAX_REQUESTS) {
        const item = items[i];
        i += 1;
        await worker(item);
      }
    }),
  );
}

const count = () => Object.keys(state.artists).length;
let lastSave = Date.now();
function maybeSave() {
  if (Date.now() - lastSave > 60000) {
    save();
    lastSave = Date.now();
    console.log(`${new Date().toISOString().slice(11, 19)} ${count()} artistes, ${queued.size - expanded.size} à explorer, ${state.requests} requêtes`);
  }
}

// ---------- 1. Classements par genre ----------
if (!state.seededCharts) {
  for (const [id, genre] of Object.entries(GENRES)) {
    const chart = await api(`/chart/${id}/artists?limit=100`);
    for (const a of chart?.data || []) add(a, genre);
    const list = await api(`/genre/${id}/artists`);
    for (const a of list?.data || []) add(a, genre);
  }
  state.seededCharts = true;
  save();
  console.log(`classements : ${count()} artistes`);
}

// ---------- 2. Artistes de notre base ----------
const base = JSON.parse(readFileSync(join(root, 'data', 'artists.json'), 'utf8'));
if (state.seededNames < base.length) {
  const rest = base.slice(state.seededNames);
  let done = state.seededNames;
  await pool(rest, async ([name, , genre]) => {
    const res = await api(`/search/artist?q=${encodeURIComponent(name)}&limit=3`);
    const hit = (res?.data || []).find((a) => keyOf(a.name) === keyOf(name));
    if (hit) add(hit, genre);
    done += 1;
    if (done % 200 === 0) {
      state.seededNames = done;
      maybeSave();
    }
  });
  state.seededNames = requests < MAX_REQUESTS ? base.length : done;
  save();
  console.log(`base PP2027 : ${count()} artistes`);
}

// ---------- 2 bis. Balayage de la recherche : toutes les combinaisons de 2 et 3 lettres ----------
// Chaque recherche renvoie jusqu'à 300 artistes, les plus populaires d'abord. On arrête la pagination
// dès que la page n'apporte plus d'artistes assez suivis.
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const queries = [];
for (const a of LETTERS) for (const b of LETTERS) queries.push(a + b);
for (const a of LETTERS) for (const b of LETTERS) for (const c of LETTERS) queries.push(a + b + c);
state.sweepDone = state.sweepDone || 0;
if (state.sweepDone < queries.length && requests < MAX_REQUESTS) {
  const rest = queries.slice(state.sweepDone);
  let done = state.sweepDone;
  for (let start = 0; start < rest.length && requests < MAX_REQUESTS; start += 200) {
    await pool(rest.slice(start, start + 200), async (q) => {
      for (let index = 0; index < 300; index += 100) {
        const res = await api(`/search/artist?q=${q}&limit=100&index=${index}`);
        const page = res?.data || [];
        for (const a of page) add(a, '');
        if (page.length < 100 || (Number(page[page.length - 1].nb_fan) || 0) < EXPAND_MIN_FANS) break;
      }
      maybeSave();
    });
    done += Math.min(200, rest.length - start);
    state.sweepDone = done;
  }
  save();
  console.log(`balayage : ${count()} artistes`);
}

// ---------- 3. Artistes similaires, de proche en proche ----------
while (count() < TARGET && requests < MAX_REQUESTS) {
  const batch = [];
  for (const id of queued) {
    if (expanded.has(id)) continue;
    batch.push(id);
    if (batch.length >= 200) break;
  }
  if (!batch.length) break;
  await pool(batch, async (id) => {
    expanded.add(id);
    const res = await api(`/artist/${id}/related?limit=50`);
    const genre = state.artists[id]?.[2] || '';
    for (const a of res?.data || []) add(a, genre);
    maybeSave();
  });
  for (const id of batch) queued.delete(id);
}

save();
console.log(`fini : ${count()} artistes, ${state.requests} requêtes au total`);
