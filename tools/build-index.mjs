// Construit l'index d'artistes servi au site, découpé par préfixe : data/idx/<2 ou 3 lettres>.json.
// Sources : data/artists.json (base choisie à la main, prioritaire) + tools/.cache/deezer-crawl.json (fans Deezer).
// Le navigateur ne charge que le petit fichier du préfixe tapé, même avec des centaines de milliers d'artistes.
// Usage : node tools/build-index.mjs
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'data', 'idx');
const crawlPath = join(root, 'tools', '.cache', 'deezer-crawl.json');
// Vrais styles Deezer (tools/fetch-genres.mjs), d'après les albums de chaque artiste.
const genresPath = join(root, 'tools', '.cache', 'deezer-genres.json');

// Niveaux selon les fans Deezer (repères : Coldplay 18 M, Stromae 3,5 M, Gojira 520 k, Rone 140 k, Novah 18 k).
const MIN_FANS = 500; // en dessous : trop confidentiel ou homonyme douteux, compte comme « hors base »
const tierOf = (fans) => (fans >= 2_000_000 ? 1 : fans >= 300_000 ? 2 : fans >= 30_000 ? 3 : 4);
// Popularité estimée des artistes de la base manuelle introuvables sur Deezer, pour l'ordre des suggestions.
const POP_OF_TIER = { 1: 5_000_000, 2: 800_000, 3: 80_000, 4: 5_000 };
const SPLIT_OVER = 4000; // un préfixe de 2 lettres plus gros est découpé en préfixes de 3 lettres
const TOP_OF_SPLIT = 400; // pour 2 lettres tapées sur un préfixe découpé : les plus populaires seulement
const STOP_WORDS = new Set(['the', 'les', 'le', 'la', 'de', 'des', 'du', 'and', 'et', 'of', 'el', 'los', 'las', 'an', 'der', 'die', 'das', 'di', 'da', 'y']);
const JUNK = /karaok|tribute|made famous|lullab|white noise|sleep|relax|meditation|workout|various artists|instrumental hits|cover band|\bfeat\.|\bft\.|bruit blanc|berceuse/i;

// Même règle que PP.artistKey (js/player.js).
const LETTERS = { ø: 'o', œ: 'oe', æ: 'ae', ß: 'ss', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' };
export function keyOf(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[øœæßłđðþı]/g, (c) => LETTERS[c])
    .replace(/&/g, ' and ')
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, '');
}

const wordKeys = (name) => name.split(/[\s\-–/]+/).map(keyOf).filter((w) => w.length >= 2 && !STOP_WORDS.has(w));

// ---------- Fusion ----------
const byKey = new Map(); // key -> { n, t, g, pop }
const curated = JSON.parse(readFileSync(join(root, 'data', 'artists.json'), 'utf8'));
for (const [n, t, g] of curated) byKey.set(keyOf(n), { n, t, g, pop: POP_OF_TIER[t], curated: true });

let crawled = 0;
let kept = 0;
if (existsSync(crawlPath)) {
  const { artists } = JSON.parse(readFileSync(crawlPath, 'utf8'));
  const genres = existsSync(genresPath) ? JSON.parse(readFileSync(genresPath, 'utf8')) : {};
  for (const [id, [n, fans, inherited]] of Object.entries(artists)) {
    // Le style noté par le crawl vient souvent d'un artiste similaire : le style Deezer des albums le remplace.
    const g = genres[id] || inherited;
    crawled += 1;
    const name = String(n).trim().replace(/\s+/g, ' ');
    const k = keyOf(name);
    if (!k || name.length > 60 || JUNK.test(name)) continue;
    const prev = byKey.get(k);
    if (prev?.curated) {
      // Base manuelle prioritaire. Un homonyme Deezer peu suivi ne doit pas faire reculer l'artiste dans les suggestions.
      prev.pop = Math.max(prev.pop, fans);
      continue;
    }
    if (fans < MIN_FANS) continue;
    if (!prev || fans > prev.pop) {
      if (!prev) kept += 1;
      byKey.set(k, { n: name, t: tierOf(fans), g: g || '', pop: fans });
    }
  }
}

const all = [...byKey.entries()].map(([k, a]) => ({ ...a, k }));
all.sort((a, b) => b.pop - a.pop || a.n.localeCompare(b.n, 'fr'));

// ---------- Découpage par préfixe ----------
const shards = new Map(); // préfixe 2 lettres -> lignes
const push = (p, a) => {
  if (!shards.has(p)) shards.set(p, new Set());
  shards.get(p).add(a);
};
for (const a of all) {
  if (a.k.length < 2) continue;
  push(a.k.slice(0, 2), a);
  for (const w of wordKeys(a.n)) if (w !== a.k) push(w.slice(0, 2), a);
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const row = (a) => [a.n, a.t, a.g];
const split = [];
let files = 0;
let biggest = 0;
const tokensOf = (a) => [a.k, ...wordKeys(a.n)];
for (const [p, set] of shards) {
  const list = [...set]; // déjà triés par popularité
  if (list.length <= SPLIT_OVER) {
    writeFileSync(join(outDir, `${p}.json`), JSON.stringify(list.map(row)));
    files += 1;
    biggest = Math.max(biggest, list.length);
    continue;
  }
  split.push(p);
  // Fichier 2 lettres : les plus populaires, plus les noms exacts de 2 lettres.
  const top = list.filter((a, i) => i < TOP_OF_SPLIT || a.k.length === 2);
  writeFileSync(join(outDir, `${p}.json`), JSON.stringify(top.map(row)));
  files += 1;
  const sub = new Map();
  for (const a of list) {
    for (const t of tokensOf(a)) {
      if (t.length < 3 || !t.startsWith(p)) continue;
      const q = t.slice(0, 3);
      if (!sub.has(q)) sub.set(q, new Set());
      sub.get(q).add(a);
    }
  }
  for (const [q, s] of sub) {
    writeFileSync(join(outDir, `${q}.json`), JSON.stringify([...s].map(row)));
    files += 1;
    biggest = Math.max(biggest, s.size);
  }
}
// Noms d'une seule lettre (-M-) : un petit fichier par lettre ou chiffre, même vide.
for (const c of 'abcdefghijklmnopqrstuvwxyz0123456789') {
  writeFileSync(join(outDir, `${c}.json`), JSON.stringify(all.filter((a) => a.k === c).map(row)));
  files += 1;
}
writeFileSync(join(outDir, '_split.json'), JSON.stringify(split.sort()));

const tiers = [1, 2, 3, 4].map((t) => all.filter((a) => a.t === t).length);
console.log(`Deezer : ${crawled} lus, ${kept} ajoutés. Total : ${all.length} artistes, paliers 1..4 : ${tiers.join(' / ')}`);
console.log(`${files} fichiers dans data/idx, ${split.length} préfixes découpés, plus gros fichier : ${biggest} artistes`);
