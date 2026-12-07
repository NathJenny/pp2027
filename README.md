# PP2027

Pronostics entre amis sur la programmation du Paléo 2027 : chaque joueur inscrit 20 noms d'artistes, et chaque nom juste rapporte des points.

## Lancer en local

```powershell
npm run dev
```

Puis ouvrir http://localhost:5190.

## Structure

- `index.html` : accueil (onboarding pseudo, compte à rebours jusqu'au 10 mars 2027 à midi)
- `pronos.html` : saisie et enregistrement des 20 artistes (`js/pronos.js`)
- `regles.html` : règles du pari
- `css/style.css` : le thème (sombre, en-tête affiche rouge Paléo)
- `js/player.js` : pseudo du joueur (localStorage) et date de clôture, partagés par les pages
- `js/app.js` : logique de l'accueil
- `netlify.toml` : configuration du déploiement Netlify (site statique, sans build)
- `reference/ancien-index.html` : l'ancien fichier « Paléo 2027 » (tronqué), gardé comme référence

## Base d'artistes

`data/artists.json` alimente les suggestions de « Mes pronos » et le barème. On y compte environ 2 600 artistes de tous genres, classés en 4 niveaux de notoriété : 1 superstar, 2 très connu, 3 connu, 4 pépite.
- Barème : +1, +2, +3 ou +4 selon le niveau, et +5 pour un artiste absent de la base.
- Listes sources par famille de genres : `data/sources/*.json`.
- Corrections manuelles (artistes décédés ou séparés retirés, niveaux ajustés, ajouts) : `tools/overrides.json`.
- Pour reconstruire la base :

```powershell
node tools/build-artists.mjs data/sources/francophone.json data/sources/urban.json data/sources/international.json data/sources/electro-metal.json data/sources/world.json
```

## Données (Supabase)

Les joueurs et leurs pronos sont dans le projet Supabase partagé avec FitDaily, dans la table `pp2027_players`.
- Il n'y a pas de compte : l'inscription renvoie une clé secrète, gardée sur l'appareil.
- La table est fermée au site ; tout passe par les fonctions `pp2027_*`, qui imposent :
  - un pseudo unique ;
  - un seul changement de pseudo ;
  - au plus 20 artistes ;
  - la clôture du 10 mars 2027 à midi.

Pour installer ou mettre à jour le schéma, coller `supabase/schema.sql` dans l'éditeur SQL de Supabase et l'exécuter.

## Résultats

- `supabase/results.sql` : programmation officielle, correspondances de noms, publication et code admin (à exécuter après `schema.sql`).
- `admin.html` (accès par code) : on colle la programmation annoncée, on valide les noms proches (fautes de frappe), on prévisualise le classement, puis on publie.
- `classement.html` : affiche « Résultats à venir » avant la publication, puis le podium et le classement complet.
- Le calcul est fait par `js/results.js` :
  - chaque artiste compte une seule fois par joueur ;
  - les points dépendent du niveau de l'artiste dans la base (+5 s'il n'y est pas) ;
  - en cas d'égalité de points, le plus grand nombre d'artistes justes départage.

## Déploiement

Netlify publie la racine du dépôt telle quelle.
