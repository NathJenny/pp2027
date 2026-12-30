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
- `.github/workflows/pages.yml` : publication sur GitHub Pages à chaque push sur `main` (construit `dist/`)
- `tools/build-site.mjs` : copie dans `dist/` uniquement les fichiers du site
- `reference/ancien-index.html` : l'ancien fichier « Paléo 2027 » (tronqué), gardé comme référence

## Base d'artistes

`data/artists.json` alimente les suggestions de « Mes pronos » et le barème. On y compte environ 4 700 artistes de tous genres, classés en 4 niveaux de notoriété : 1 superstar, 2 très connu, 3 connu, 4 pépite.
- Barème : +1, +2, +3 ou +4 selon le niveau, et +5 pour un artiste absent de la base.
- Listes sources par famille de genres : `data/sources/*.json`.
- Line-ups de petits festivals (Suisse, France, Belgique, Europe, Amériques, Afrique, Asie, Océanie, jazz et musiques du monde) : `data/sources/festivals-*.json`. Elles ajoutent seulement des artistes absents, sans changer le niveau des autres.
- Corrections manuelles (artistes décédés ou séparés retirés, niveaux ajustés, ajouts) : `tools/overrides.json`.
- Pour reconstruire la base :

```powershell
node tools/build-artists.mjs data/sources/francophone.json data/sources/urban.json data/sources/international.json data/sources/electro-metal.json data/sources/world.json --extra data/sources/festivals-ch-fr-be.json data/sources/festivals-europe.json data/sources/festivals-ameriques.json data/sources/festivals-monde.json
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

## Mot de passe du jeu

- `supabase/invite.sql` (à exécuter après `results.sql`) : l'inscription demande un mot de passe commun, donné aux amis par l'organisateur et vérifié par la base.
- Le classement n'est lisible que par les joueurs inscrits et par l'admin.
- Pour changer le mot de passe, relancer seulement la dernière instruction du script.
- `supabase/stats.sql` (à exécuter après `invite.sql`) : ajoute le nombre de joueurs qui ont déjà inscrit au moins un artiste, affiché sur l'accueil.
- `supabase/payments.sql` (à exécuter après `stats.sql`) : suivi des paiements TWINT dans l'admin ; les joueurs voient la cagnotte et leur propre paiement.
- `supabase/trends.sql` (à exécuter après `paid-only.sql`) : paiement visible par le joueur, numéro TWINT réservé aux inscrits (à écrire dans le script au moment de l'exécuter, jamais dans le dépôt ; copie remplie possible dans `supabase/local/`, ignoré par git), et encart « Les tendances » de l'accueil, qui ne donne que des nombres.

## Résultats

- Cases à rôle fixe : 1 à 3 coups de cœur (points doublés), 4 à 6 seul contre tous (points doublés si le joueur est le seul à avoir mis ce nom), 7 à 20 points normaux. Pas de cumul. Chaque nom garde sa case à l'enregistrement (`supabase/slots.sql`).
- Après la publication, chaque joueur peut revoir l'annonce avec « Revoir l'annonce des résultats ».
- Le soir des résultats, `classement.html` propose une révélation pas à pas : les trophées (artiste le plus choisi, artiste le moins connu trouvé, coup de génie, grand oublié, gros flop, roi des pépites, cœur qui a vu juste, lanterne rouge), puis le podium de la 3e à la 1re place.

- `supabase/results.sql` : programmation officielle, correspondances de noms, publication et code admin (à exécuter après `schema.sql`).
- `admin.html` (accès par code) : on colle la programmation annoncée, on valide les noms proches (fautes de frappe), on prévisualise le classement, puis on publie.
- `classement.html` : affiche « Résultats à venir » avant la publication, puis le podium et le classement complet.
- Le calcul est fait par `js/results.js` :
  - chaque artiste compte une seule fois par joueur ;
  - les points dépendent du niveau de l'artiste dans la base (+5 s'il n'y est pas) ;
  - en cas d'égalité de points, le plus grand nombre d'artistes justes départage.

## Grande base d'artistes (Deezer)

- `tools/crawl-deezer.mjs` explore l'API publique de Deezer (sans clé) à partir de notre base et des « artistes similaires », avec le nombre de fans de chacun. Reprise automatique depuis `tools/.cache/`.
- `tools/build-index.mjs` fusionne la base manuelle (prioritaire) et Deezer, puis découpe le tout par préfixe dans `data/idx/` : le site ne charge que le fichier des lettres tapées.
- Niveaux selon les fans Deezer : 2 M et plus superstar, 300 k très connu, 30 k connu, en dessous pépite ; moins de 500 fans = hors base.
- Vérification des niveaux : `node tools/recheck-fans.mjs` relit les fans (base manuelle et artistes proches d'un seuil), `node tools/apply-levels.mjs` applique les niveaux, puis `node tools/build-index.mjs`. À refaire aussi après `build-artists.mjs`, qui remet les anciens niveaux. Dernière vérification : 30 décembre 2026.
- `deezer` dans `tools/overrides.json` : vrai profil des artistes au nom différent sur Deezer (Korn, P!nk). `tiers` : niveau forcé.
- Recherche arrêtée le 8 décembre 2026 : 402 000 artistes lus sur Deezer, 97 238 dans la base (264 superstars, 1 781 très connus, 8 364 connus, 86 829 pépites). Au-delà, la recherche ne trouvait presque plus que des profils de moins de 500 fans.

```powershell
node tools/crawl-deezer.mjs 400000
```

```powershell
node tools/build-index.mjs
```

## Déploiement

Site en ligne : https://pp2027.nathjy.com (Cloudflare Pages, dépôt public `NathJenny/pp2027`). Chaque push sur `main` le republie : Cloudflare lance `node tools/build-site.mjs` et publie `dist/`.

L'ancienne adresse https://nathjenny.github.io/pp2027/ reste publiée par le workflow GitHub Pages, et `js/demenagement.js` y renvoie chaque visiteur vers la nouvelle en emportant son inscription (clé secrète) dans le fragment d'URL. À garder en ligne jusqu'à la fin du jeu. Aucun secret dans le dépôt : le mot de passe du jeu et le code admin ne sont stockés que chiffrés dans Supabase.

L'ancienne adresse https://pp2027-paleo.netlify.app redirige vers la nouvelle (déploiement Netlify qui ne contient qu'un fichier `_redirects`).
