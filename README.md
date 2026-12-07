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

## Données (Supabase)

Les joueurs et leurs pronos sont dans le projet Supabase partagé avec FitDaily, dans la table `pp2027_players`.
- Il n'y a pas de compte : l'inscription renvoie une clé secrète, gardée sur l'appareil.
- La table est fermée au site ; tout passe par les fonctions `pp2027_*`, qui imposent :
  - un pseudo unique ;
  - un seul changement de pseudo ;
  - au plus 20 artistes ;
  - la clôture du 10 mars 2027 à midi.

Pour installer ou mettre à jour le schéma, coller `supabase/schema.sql` dans l'éditeur SQL de Supabase et l'exécuter.

## Déploiement

Netlify publie la racine du dépôt telle quelle.
