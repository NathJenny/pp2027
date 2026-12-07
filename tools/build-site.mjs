// Prépare dist/ : uniquement les fichiers servis aux joueurs.
// Les sources de la base d'artistes, les scripts SQL, les outils et l'ancien fichier restent hors ligne.
import { cpSync, rmSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, 'data'), { recursive: true });

for (const file of readdirSync(root)) {
  if (file.endsWith('.html') || file === 'favicon.svg') cpSync(join(root, file), join(dist, file));
}
cpSync(join(root, 'css'), join(dist, 'css'), { recursive: true });
cpSync(join(root, 'js'), join(dist, 'js'), { recursive: true });
cpSync(join(root, 'data', 'idx'), join(dist, 'data', 'idx'), { recursive: true });

console.log('dist/ prêt :', readdirSync(dist).join(', '));
