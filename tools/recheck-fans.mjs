// Relit sur Deezer le nombre de fans des artistes dont le niveau peut changer. Résultat : tools/.cache/deezer-recheck.json.
// - Base manuelle (data/artists.json) : recherche par nom, car le crawl n'a pas les profils de toutes les stars.
// - Reste de la base : relecture des profils à moins de 15 % d'un seuil (30 k, 300 k, 2 M), et d'un échantillon pour contrôle.
// Reprise automatique si on relance ; supprimer deezer-recheck.json pour repartir de zéro.
// Usage : node tools/recheck-fans.mjs, puis node tools/apply-levels.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { keyOf } from './keys.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const donePath = join(root, 'tools', '.cache', 'deezer-recheck.json');
const THRESHOLDS = [30_000, 300_000, 2_000_000];
const MARGIN = 0.15;
const SAMPLE = 300;
const MIN_INTERVAL_MS = 108; // ~9 requêtes/s, sous la limite Deezer (50 / 5 s)
const CONCURRENCY = 8;

const { artists } = JSON.parse(readFileSync(join(root, 'tools', '.cache', 'deezer-crawl.json'), 'utf8'));
const names = JSON.parse(readFileSync(join(root, 'data', 'artists.json'), 'utf8')).map(([n]) => n);
// Artistes dont le vrai profil Deezer porte un autre nom (Korn -> KoЯn) : id à lire directement.
const profileOf = JSON.parse(readFileSync(join(root, 'tools', 'overrides.json'), 'utf8')).deezer || {};
const done = existsSync(donePath) ? JSON.parse(readFileSync(donePath, 'utf8')) : { names: {}, ids: {} };

const curated = new Set(names.map(keyOf));
const others = Object.entries(artists).filter(([, [n, fans]]) => fans >= 20_000 && !curated.has(keyOf(n)));
const near = others.filter(([, [, fans]]) => THRESHOLDS.some((t) => Math.abs(fans / t - 1) <= MARGIN));
const step = Math.max(1, Math.floor(others.length / SAMPLE));
const ids = new Set([...near, ...others.filter((_, i) => i % step === 0)].map(([id]) => id));

const todo = [
  ...names.filter((n) => !(n in done.names)).map((n) => ['names', n]),
  ...[...ids].filter((id) => !(id in done.ids)).map((id) => ['ids', id]),
];
console.log(`${names.length} noms et ${ids.size} profils à relire, ${todo.length} restants`);

let last = 0;
async function api(path) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const wait = Math.max(0, last + MIN_INTERVAL_MS - Date.now());
    last = Date.now() + wait;
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      const body = await (await fetch(`https://api.deezer.com${path}`)).json();
      if (body.error?.code === 800) return null; // profil supprimé
      if (!body.error) return body;
      await new Promise((r) => setTimeout(r, 5000)); // quota dépassé : on patiente
    } catch {
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
  return undefined; // échec : à reprendre au prochain lancement
}

async function read(kind, what) {
  if (kind === 'ids') {
    const a = await api(`/artist/${what}`);
    return a && [a.name, Number(a.nb_fan) || 0];
  }
  if (profileOf[what]) {
    const a = await api(`/artist/${profileOf[what]}`);
    return a && { same: [[a.id, a.name, Number(a.nb_fan) || 0]], other: [] };
  }
  const res = await api(`/search/artist?q=${encodeURIComponent(what)}&limit=25`);
  if (!res) return res;
  // Tous les profils qui portent exactement ce nom, le plus suivi d'abord ; sinon les premiers résultats, pour contrôle.
  const rows = (res.data || []).map((a) => [a.id, a.name, Number(a.nb_fan) || 0]);
  const same = rows.filter((a) => keyOf(a[1]) === keyOf(what)).sort((a, b) => b[2] - a[2]);
  return { same: same.slice(0, 5), other: same.length ? [] : rows.slice(0, 3) };
}

const save = () => writeFileSync(donePath, JSON.stringify(done));
let i = 0;
let failed = 0;
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (i < todo.length) {
    const [kind, what] = todo[i];
    i += 1;
    const res = await read(kind, what);
    if (res === undefined) failed += 1;
    else done[kind][what] = res;
    if (i % 500 === 0) { save(); console.log(`${i} / ${todo.length}`); }
  }
}));
save();
console.log(failed ? `${failed} échecs : relancer la commande.` : 'Terminé.');
if (failed) process.exitCode = 1;
