// Applique les fans relus par tools/recheck-fans.mjs : niveaux de data/artists.json et fans du crawl. Ensuite : build-index.mjs.
// Un artiste introuvable, ou dont le profil a moins de 500 fans (homonyme douteux), garde son niveau.
// Usage : node tools/apply-levels.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tierOf } from './keys.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const artistsPath = join(root, 'data', 'artists.json');
const crawlPath = join(root, 'tools', '.cache', 'deezer-crawl.json');
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));

const { names, ids } = json(join(root, 'tools', '.cache', 'deezer-recheck.json'));
const forced = json(join(root, 'tools', 'overrides.json')).tiers || {};
const artists = json(artistsPath);
const moves = {};
let kept = 0;
for (const a of artists) {
  const fans = names[a[0]]?.same[0]?.[2] ?? 0;
  if (fans < 500) kept += 1;
  const t = forced[a[0]] ?? (fans < 500 ? a[1] : tierOf(fans));
  if (t !== a[1]) moves[`${a[1]} -> ${t}`] = (moves[`${a[1]} -> ${t}`] || 0) + 1;
  a[1] = t;
}
writeFileSync(artistsPath, JSON.stringify(artists), 'utf8');

const crawl = json(crawlPath);
let moved = 0;
for (const [id, row] of Object.entries(ids)) {
  if (!row || !crawl.artists[id]) continue;
  if (tierOf(row[1]) !== tierOf(crawl.artists[id][1])) moved += 1;
  crawl.artists[id][1] = row[1];
}
writeFileSync(crawlPath, JSON.stringify(crawl));
console.log(`Base manuelle : ${Object.values(moves).reduce((s, n) => s + n, 0)} niveaux changés, ${kept} gardés faute de profil fiable.`, moves);
console.log(`Base Deezer : ${moved} niveaux changés.`);
