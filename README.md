# PP2027

Pronostics entre amis sur la programmation du Paléo 2027 : chaque joueur inscrit 20 noms d'artistes, et chaque nom juste rapporte des points.

## Lancer en local

```powershell
npm run dev
```

Puis ouvrir http://localhost:5190.

## Structure

- `index.html` : accueil (onboarding pseudo, compte à rebours jusqu'au 10 mars 2027 à midi)
- `pronos.html` : saisie des 20 noms (à venir)
- `regles.html` : règles du pari
- `css/style.css` : le thème (sombre, en-tête affiche rouge Paléo)
- `js/player.js` : pseudo du joueur (localStorage) et date de clôture, partagés par les pages
- `js/app.js` : logique de l'accueil
- `netlify.toml` : configuration du déploiement Netlify (site statique, sans build)
- `reference/ancien-index.html` : l'ancien fichier « Paléo 2027 » (tronqué), gardé comme référence

## Déploiement

Netlify publie la racine du dépôt telle quelle.
