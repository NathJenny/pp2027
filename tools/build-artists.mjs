// Fusionne des listes d'artistes JSON [{n, t, g}] en data/artists.json, sans doublons.
// Usage : node tools/build-artists.mjs <fichier1.json> [fichier2.json ...]
// Les listes sources sont gardées dans data/sources/ ; les corrections dans tools/overrides.json.
// En cas de doublon (même nom sans accents ni majuscules), on garde le palier le plus connu (t le plus petit).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'data', 'artists.json');

// Même règle que PP.artistKey (js/player.js).
const LETTERS = { ø: 'o', œ: 'oe', æ: 'ae', ß: 'ss', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' };
export function keyOf(name) {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[øœæßłđðþı]/g, (c) => LETTERS[c])
    .replace(/&/g, ' and ')
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, '');
}

// Les fichiers placés après --extra (line-ups de petits festivals) ne font qu'ajouter des artistes absents :
// ils ne changent jamais le niveau d'un artiste déjà présent, et un nouvel artiste n'y est jamais « superstar ».
const byKey = new Map();
const extraByKey = new Map();
let read = 0;
let extra = false;
for (const file of process.argv.slice(2)) {
  if (file === '--extra') {
    extra = true;
    continue;
  }
  const list = JSON.parse(readFileSync(file, 'utf8'));
  for (const a of list) {
    const n = String(a.n || '').trim().replace(/\s+/g, ' ');
    let t = Number(a.t);
    if (!n || ![1, 2, 3, 4].includes(t)) continue;
    read += 1;
    const k = keyOf(n);
    if (!k) continue;
    if (extra) t = Math.max(t, 2);
    const target = extra ? extraByKey : byKey;
    const prev = target.get(k);
    if (!prev || t < prev.t) target.set(k, { n, t, g: a.g || '' });
  }
}
let added = 0;
for (const [k, a] of extraByKey) {
  if (byKey.has(k)) continue;
  byKey.set(k, a);
  added += 1;
}
if (extraByKey.size) console.log(`festivals : ${extraByKey.size} artistes lus, ${added} nouveaux`);

// Corrections manuelles : artistes retirés (décédés, séparés), niveaux corrigés, ajouts.
const overrides = JSON.parse(readFileSync(join(root, 'tools', 'overrides.json'), 'utf8'));
for (const name of overrides.remove || []) byKey.delete(keyOf(name));
for (const [name, t, g] of overrides.add || []) byKey.set(keyOf(name), { n: name, t, g });
for (const [name, t] of Object.entries(overrides.tiers || {})) {
  const a = byKey.get(keyOf(name));
  if (a) a.t = t;
  else console.warn(`niveau ignoré, artiste absent : ${name}`);
}

const artists = [...byKey.values()].sort((a, b) => a.n.localeCompare(b.n, 'fr'));
mkdirSync(dirname(out), { recursive: true });
// Format compact : [nom, palier, genre]
writeFileSync(out, JSON.stringify(artists.map((a) => [a.n, a.t, a.g])), 'utf8');

const tiers = [1, 2, 3, 4].map((t) => artists.filter((a) => a.t === t).length);
console.log(`${read} lus, ${artists.length} artistes uniques -> ${out}`);
console.log(`paliers 1..4 : ${tiers.join(' / ')}`);
