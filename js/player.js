// PP2027 — joueur courant et accès à Supabase, partagés par toutes les pages.
// L'inscription renvoie une clé secrète gardée sur l'appareil (localStorage).
// Avec un mot de passe, la connexion (pseudo + mot de passe) renvoie la même clé sur un autre appareil.
// Toutes les règles (pseudo unique, changement unique, clôture) sont imposées côté serveur
// par les fonctions pp2027_* (voir supabase/schema.sql).
const PP = {
  SUPABASE_URL: 'https://isijqtcgrlwgnrtiewvr.supabase.co',
  // Clé publique (publishable) : faite pour être dans le navigateur, les droits sont gérés par la base.
  SUPABASE_KEY: 'sb_publishable_CUarT2VHfzDD0_1K6_S0NA_ato2B2Rz',

  // Clôture des pronos : 10 mars 2027 à 12:00, heure suisse (CET, UTC+1).
  DEADLINE: new Date('2027-03-10T12:00:00+01:00'),

  // Barème : plus un artiste est connu, moins il rapporte. Hors base = pari le plus audacieux.
  POINTS: { 1: 1, 2: 2, 3: 3, 4: 4, out: 5 },
  TIER_LABELS: { 1: 'Superstar', 2: 'Très connu', 3: 'Connu', 4: 'Pépite', out: 'Hors base' },

  // Cases à rôle fixe :
  // - 1 à 3, coups de cœur : points doublés ;
  // - 4 à 6, seul contre tous : points doublés si on est le seul joueur à avoir mis ce nom ;
  // - 7 à 20 : points normaux. Les bonus ne se cumulent jamais.
  FAVORITES: 3,
  FAVORITE_MULTIPLIER: 2,
  SOLO_SLOTS: 3,
  SOLO_MULTIPLIER: 2,
  SLOT_GROUPS: [
    { id: 'favorite', start: 0, title: '♥ Coups de cœur', text: 'Points doublés' },
    { id: 'solo', start: 3, title: '★ Seul contre tous', text: 'Points doublés si tu es le seul à l’avoir mis' },
    { id: 'other', start: 6, title: 'Tes autres noms', text: 'Points normaux' },
  ],

  // Rôle de la case `index` (0 = première) : 'favorite', 'solo' ou null.
  slotOf(index) {
    if (index < PP.FAVORITES) return 'favorite';
    if (index < PP.FAVORITES + PP.SOLO_SLOTS) return 'solo';
    return null;
  },

  // Participation, en CHF (cagnotte = joueurs ayant payé × ENTRY_FEE).
  ENTRY_FEE: 10,
  SITE_URL: 'https://pp2027.nathjy.com/',

  // Lettres que la suppression des accents ne transforme pas (sinon MØ deviendrait « m », comme -M-).
  LETTERS: { ø: 'o', œ: 'oe', æ: 'ae', ß: 'ss', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' },

  // Clé de comparaison des noms : sans accents, majuscules, ponctuation ni « The » initial.
  // Même règle dans tools/build-index.mjs et tools/build-artists.mjs (qui laissent de côté les noms sans lettre latine).
  // Nom sans lettre latine ni chiffre (« !!! », « Кино ») : on le compare tel quel, sans les espaces.
  artistKey(name) {
    const plain = String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const key = plain
      .replace(/[øœæßłđðþı]/g, (c) => PP.LETTERS[c])
      .replace(/&/g, ' and ')
      .replace(/^the\s+/, '')
      .replace(/[^a-z0-9]+/g, '');
    return key || plain.replace(/\s+/g, '');
  },

  TOKEN_KEY: 'pp2027.token',
  PLAYER_KEY: 'pp2027.player',
  LEGACY_PSEUDO_KEY: 'pp2027.pseudo',

  ERRORS: {
    pseudo_too_short: 'Ton pseudo doit faire au moins 2 caractères.',
    pseudo_too_long: 'Ton pseudo doit faire 20 caractères au maximum.',
    pseudo_taken: 'Ce pseudo est déjà pris. Choisis-en un autre.',
    already_changed: 'Tu as déjà utilisé ton changement de pseudo.',
    same_pseudo: 'C’est déjà ton pseudo.',
    closed: 'Les pronos sont fermés depuis le 10 mars 2027 à midi.',
    too_many_picks: 'Tu ne peux pas annoncer plus de 20 artistes.',
    unknown_player: 'Ton inscription est introuvable sur cet appareil.',
    forbidden: 'Code admin incorrect.',
    bad_invite: 'Mot de passe du jeu incorrect. Demande-le à l’organisateur.',
    password_too_short: 'Ton mot de passe doit faire au moins 6 caractères.',
    password_too_long: 'Ton mot de passe doit faire 72 caractères au maximum.',
    bad_login: 'Pseudo ou mot de passe incorrect.',
    too_many_tries: 'Trop d’essais ratés. Réessaie dans 15 minutes.',
    network: 'Connexion impossible. Vérifie ta connexion et réessaie.',
  },

  // ---------- Stockage local ----------
  read(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },

  write(key, value) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      /* stockage indisponible (navigation privée stricte) */
    }
  },

  getToken() {
    return PP.read(PP.TOKEN_KEY);
  },

  // Dernier état connu du joueur, pour afficher la page sans attendre le réseau.
  getPlayer() {
    try {
      return JSON.parse(PP.read(PP.PLAYER_KEY)) || null;
    } catch {
      return null;
    }
  },

  setPlayer(player) {
    PP.write(PP.PLAYER_KEY, player ? JSON.stringify(player) : null);
    return player;
  },

  // Pseudo saisi avec l'ancienne version (avant Supabase), pour préremplir l'inscription.
  getLegacyPseudo() {
    return PP.read(PP.LEGACY_PSEUDO_KEY) || '';
  },

  forget() {
    PP.write(PP.TOKEN_KEY, null);
    PP.setPlayer(null);
  },

  // ---------- Appels Supabase ----------
  async rpc(name, args) {
    let response;
    try {
      response = await fetch(`${PP.SUPABASE_URL}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: PP.SUPABASE_KEY,
          Authorization: `Bearer ${PP.SUPABASE_KEY}`,
        },
        body: JSON.stringify(args),
      });
    } catch {
      throw PP.error('network');
    }
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const message = body && body.message;
      if (message in PP.ERRORS) {
        if (message === 'unknown_player') PP.forget();
        throw PP.error(message);
      }
      // Erreur inattendue de la base : on garde son message pour pouvoir la diagnostiquer.
      const err = new Error(`Erreur du serveur${message ? ` : ${message}` : ''}. Réessaie plus tard.`);
      err.code = 'server';
      throw err;
    }
    return body;
  },

  error(code) {
    const err = new Error(PP.ERRORS[code] || PP.ERRORS.network);
    err.code = code;
    return err;
  },

  async register(pseudo, invite, password) {
    const result = await PP.rpc('pp2027_register', { p_pseudo: pseudo, p_invite: invite, p_password: password });
    PP.write(PP.TOKEN_KEY, result.token);
    PP.write(PP.LEGACY_PSEUDO_KEY, null);
    return PP.setPlayer(result.player);
  },

  async login(pseudo, password) {
    const result = await PP.rpc('pp2027_login', { p_pseudo: pseudo, p_password: password });
    if (!result || result.error) throw PP.error(result && result.error in PP.ERRORS ? result.error : 'bad_login');
    PP.write(PP.TOKEN_KEY, result.token);
    PP.write(PP.LEGACY_PSEUDO_KEY, null);
    return PP.setPlayer(result.player);
  },

  async setPassword(password) {
    return PP.setPlayer(await PP.rpc('pp2027_set_password', { p_token: PP.getToken(), p_password: password }));
  },

  async refresh() {
    return PP.setPlayer(await PP.rpc('pp2027_me', { p_token: PP.getToken() }));
  },

  async rename(pseudo) {
    return PP.setPlayer(await PP.rpc('pp2027_rename', { p_token: PP.getToken(), p_pseudo: pseudo }));
  },

  async savePicks(picks) {
    return PP.setPlayer(await PP.rpc('pp2027_save_picks', { p_token: PP.getToken(), p_picks: picks }));
  },

  // ---------- Résultats ----------
  results(adminCode) {
    // Réservé aux joueurs inscrits (clé de l'appareil) et à l'admin (code).
    return PP.rpc('pp2027_results', { p_code: adminCode || null, p_token: adminCode ? null : PP.getToken() });
  },

  // ---------- Pages internes ----------
  // Renvoie à l'accueil si l'appareil n'est pas inscrit, sinon affiche le pseudo et le rafraîchit.
  async requirePlayer() {
    if (!PP.getToken()) {
      window.location.replace('index.html');
      return null;
    }
    const show = (player) => {
      if (!player) return;
      document.querySelectorAll('[data-pseudo]').forEach((el) => {
        el.textContent = player.pseudo;
      });
    };
    show(PP.getPlayer());
    try {
      const player = await PP.refresh();
      show(player);
      return player;
    } catch (err) {
      if (err.code === 'unknown_player') window.location.replace('index.html');
      return PP.getPlayer();
    }
  },
};
