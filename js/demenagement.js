// Déménagement vers https://pp2027.nathjy.com.
// L'ancienne adresse (nathjenny.github.io/pp2027) y renvoie chaque visiteur en emportant son inscription
// (clé secrète et joueur) dans le fragment d'URL (la partie après #, jamais envoyée à un serveur).
// La nouvelle adresse la reprend si ce navigateur n'y est pas encore inscrit, puis efface le fragment.
// Chargé en premier dans <head>, avant player.js.
(function () {
  var NEW_ORIGIN = 'https://pp2027.nathjy.com';
  var OLD_HOST = 'nathjenny.github.io';
  var PREFIX = '#pp-import=';
  // Les mêmes clés que TOKEN_KEY, PLAYER_KEY et LEGACY_PSEUDO_KEY dans player.js
  var KEYS = ['pp2027.token', 'pp2027.player', 'pp2027.pseudo'];

  try {
    if (location.hostname === OLD_HOST) {
      var data = {}, found = false;
      KEYS.forEach(function (k) {
        var v = localStorage.getItem(k);
        if (v != null) { data[k] = v; found = true; }
      });
      var page = location.pathname.replace(/^\/pp2027(\/|$)/, '/');
      var hash = found ? PREFIX + encodeURIComponent(JSON.stringify(data)) : location.hash;
      document.documentElement.style.visibility = 'hidden';
      location.replace(NEW_ORIGIN + page + location.search + hash);
      return;
    }

    if (location.hash.indexOf(PREFIX) === 0) {
      var incoming = JSON.parse(decodeURIComponent(location.hash.slice(PREFIX.length)));
      if (!localStorage.getItem('pp2027.token')) {
        KEYS.forEach(function (k) {
          if (typeof incoming[k] === 'string') localStorage.setItem(k, incoming[k]);
        });
      }
      history.replaceState(null, '', location.pathname + location.search);
    }
  } catch (e) {
    // En cas de souci (stockage bloqué, fragment illisible), le site s'ouvre normalement.
  }
})();
