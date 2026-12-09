// Récupère le vrai style musical de chaque artiste gardé dans la base, d'après le genre Deezer de ses albums
// (vote à la majorité sur ses 10 derniers albums). Remplace le style « hérité » d'un artiste similaire,
// souvent faux, que notait tools/crawl-deezer.mjs.
// Les plus populaires d'abord. Reprise automatique : tools/.cache/deezer-genres.json ({ id: style }).
// Usage : node tools/fetch-genres.mjs
import { readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const crawlPath = join(root, 'tools', '.cache', 'deezer-crawl.json');
const outPath = join(root, 'tools', '.cache', 'deezer-genres.json');
const MIN_FANS = 500; // même seuil que tools/build-index.mjs
const CONCURRENCY = 4;
const MIN_INTERVAL_MS = 120; // ~8 requêtes/s, sous la limite Deezer (50 / 5 s)

// Genres Deezer (https://api.deezer.com/genre), en français.
const DEEZER_GENRES = {
  132: 'pop', 116: 'rap', 152: 'rock', 113: 'dance', 165: 'r&b', 85: 'alternatif', 106: 'électro',
  466: 'folk', 144: 'reggae', 129: 'jazz', 98: 'classique', 173: 'musique de film', 464: 'metal',
  169: 'soul & funk', 2: 'musique africaine', 16: 'musique asiatique', 153: 'blues', 75: 'musique brésilienne',
  81: 'musique indienne', 95: 'jeunesse', 197: 'latino', 52: 'chanson',
};

const keyOf = (name) =>
  String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/^the\s+/, '').replace(/[^a-z0-9]+/g, '');

const { artists } = JSON.parse(readFileSync(crawlPath, 'utf8'));
const curatedKeys = new Set(JSON.parse(readFileSync(join(root, 'data', 'artists.json'), 'utf8')).map(([n]) => keyOf(n)));
const genres = existsSync(outPath) ? JSON.parse(readFileSync(outPath, 'utf8')) : {};

// Artistes servis par le site : assez de fans, ou homonyme d'un artiste de la base manuelle.
const todo = Object.entries(artists)
  .filter(([id, [n, fans]]) => !(id in genres) && (fans >= MIN_FANS || curatedKeys.has(keyOf(n))))
  .sort((a, b) => b[1][1] - a[1][1])
  .map(([id]) => id);
console.log(`${todo.length} artistes à traiter, ${Object.keys(genres).length} déjà faits`);

let last = 0;
async function api(path) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const wait = Math.max(0, last + MIN_INTERVAL_MS - Date.now());
    last = Date.now() + wait;
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      const body = await (await fetch(`https://api.deezer.com${path}`)).json();
      if (body?.error) {
        if (body.error.code === 4) { await new Promise((r) => setTimeout(r, 5000)); continue; }
        return null;
      }
      return body;
    } catch {
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
  return undefined; // échec réseau : on réessaiera au prochain lancement
}

function save() {
  writeFileSync(`${outPath}.tmp`, JSON.stringify(genres));
  renameSync(`${outPath}.tmp`, outPath);
}

let done = 0;
let lastSave = Date.now();
let i = 0;
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (i < todo.length) {
      const id = todo[i];
      i += 1;
      const res = await api(`/artist/${id}/albums?limit=10`);
      if (res === undefined) continue;
      const votes = {};
      for (const album of res?.data || []) {
        const g = DEEZER_GENRES[album.genre_id];
        if (g) votes[g] = (votes[g] || 0) + 1;
      }
      genres[id] = Object.entries(votes).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
      done += 1;
      if (Date.now() - lastSave > 60000) {
        save();
        lastSave = Date.now();
        console.log(`${new Date().toISOString().slice(11, 19)} ${done} / ${todo.length}`);
      }
    }
  }),
);
save();
console.log(`Terminé : ${done} styles récupérés.`);
