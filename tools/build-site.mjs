// Prépare dist/ : uniquement les fichiers servis aux joueurs.
// Les sources de la base d'artistes, les scripts SQL, les outils et l'ancien fichier restent hors ligne.
import { cpSync, rmSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, 'data'), { recursive: true });

for (const file of readdirSync(root)) {
  if (file.endsWith('.html') || file === 'favicon.svg' || file === 'manifest.webmanifest') cpSync(join(root, file), join(dist, file));
}
cpSync(join(root, 'css'), join(dist, 'css'), { recursive: true });
cpSync(join(root, 'img'), join(dist, 'img'), { recursive: true });
cpSync(join(root, 'js'), join(dist, 'js'), { recursive: true });
cpSync(join(root, 'data', 'idx'), join(dist, 'data', 'idx'), { recursive: true });

// Les navigateurs gardent css/ et js/ en cache plusieurs heures : chaque lien reçoit ?v=<empreinte du fichier>,
// qui change dès que le fichier change, pour que les joueurs aient toujours la dernière version.
const stamp = (path) => createHash('sha256').update(readFileSync(join(root, path))).digest('hex').slice(0, 10);
for (const file of readdirSync(dist).filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(join(dist, file), 'utf8')
    .replace(/(href|src)="((?:css|js)\/[\w.-]+\.(?:css|js))"/g, (_, attr, path) => `${attr}="${path}?v=${stamp(path)}"`);
  writeFileSync(join(dist, file), html);
}

console.log('dist/ prêt :', readdirSync(dist).join(', '));
