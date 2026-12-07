// PP2027 — joueur courant (pseudo) et date de clôture, partagés par toutes les pages.
const PP = {
  // Clôture des pronos : 10 mars 2027 à 12:00, heure suisse (CET, UTC+1).
  DEADLINE: new Date('2027-03-10T12:00:00+01:00'),
  STORAGE_KEY: 'pp2027.pseudo',

  getPseudo() {
    try {
      return localStorage.getItem(PP.STORAGE_KEY) || '';
    } catch {
      return '';
    }
  },

  setPseudo(pseudo) {
    try {
      localStorage.setItem(PP.STORAGE_KEY, pseudo);
    } catch {
      /* stockage indisponible (navigation privée) : on garde le pseudo pour la session */
    }
  },

  // Un joueur peut changer de pseudo une seule fois après l'avoir choisi.
  CHANGED_KEY: 'pp2027.pseudoChanged',

  canChangePseudo() {
    try {
      return localStorage.getItem(PP.CHANGED_KEY) !== '1';
    } catch {
      return false;
    }
  },

  changePseudo(pseudo) {
    if (!PP.canChangePseudo()) return false;
    PP.setPseudo(pseudo);
    try {
      localStorage.setItem(PP.CHANGED_KEY, '1');
    } catch {
      /* rien à faire */
    }
    return true;
  },

  // Sur les pages internes : renvoie à l'accueil si le joueur n'a pas encore de pseudo.
  requirePseudo() {
    const pseudo = PP.getPseudo();
    if (!pseudo) {
      window.location.replace('index.html');
      return '';
    }
    document.querySelectorAll('[data-pseudo]').forEach((el) => {
      el.textContent = pseudo;
    });
    return pseudo;
  },
};
