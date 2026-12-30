// PP2027 — « Les tendances » de l'accueil : des nombres sur l'ensemble des listes, jamais un nom d'artiste ni un pseudo.
// La base ne connaît pas les niveaux : chaque joueur envoie ceux de sa propre liste (voir supabase/trends.sql).
const PPTrends = {
  // Au pluriel dans une phrase. 5 = hors base.
  MANY: { 1: 'superstars', 2: 'artistes très connus', 3: 'artistes connus', 4: 'pépites', 5: 'artistes hors base' },
  ONE: { 1: 'superstar', 2: 'artiste très connu', 3: 'artiste connu', 4: 'pépite', 5: 'artiste hors base' },
  SAME: {
    1: 'La même superstar',
    2: 'Le même artiste très connu',
    3: 'Le même artiste connu',
    4: 'La même pépite',
    5: 'Le même artiste hors base',
  },

  // Envoie les niveaux de la liste du joueur s'ils ne sont pas à jour. Sans effet visible en cas d'échec.
  async sync(player) {
    if (!player || player.tiersOk !== false || !(player.picks || []).length) return;
    try {
      const found = await Promise.all(player.picks.map((name) => (PP.artistKey(name) ? PPArtists.find(name) : 'vide')));
      if (PPArtists.failed) return; // réseau coupé : on réessaiera à la prochaine visite
      const tiers = found.map((a) => (a === 'vide' ? 0 : a ? a.t : 5));
      await PP.rpc('pp2027_set_tiers', { p_token: PP.getToken(), p_picks: player.picks, p_tiers: tiers });
    } catch {
      /* réessayé à la prochaine visite */
    }
  },

  facts(t) {
    const { MANY, ONE, SAME } = PPTrends;
    const total = (tier) => (t.totals && t.totals[tier]) || 0;
    const facts = [];
    if (t.top) facts.push(['🔥', `${SAME[t.top.tier]} est dans la liste de ${t.top.count} joueurs.`]);
    if (total(1)) facts.push(['⭐', `Des superstars ont été choisies ${total(1)} fois.`]);
    // Records : qui a mis le plus d'un même niveau dans sa liste.
    for (const [tier, icon] of [[5, '🎲'], [4, '💎'], [1, '🎤']]) {
      const r = t.records && t.records[tier];
      if (!r || r.n < 2) continue;
      facts.push([icon, r.who > 1
        ? `${r.who} joueurs ont choisi ${r.n} ${MANY[tier]} chacun. C’est le record.`
        : `Un joueur a choisi ${r.n} ${MANY[tier]}.`]);
    }
    if (!total(5)) facts.push(['🎲', `Personne n’a encore osé un ${ONE[5]}.`]);
    if (t.hearts) {
      facts.push(['♥', t.heartStars
        ? `${t.heartStars} coup${t.heartStars > 1 ? 's' : ''} de cœur sur ${t.hearts} ${t.heartStars > 1 ? 'sont des superstars' : 'est une superstar'}.`
        : 'Aucune superstar parmi les coups de cœur.']);
    }
    facts.push(['★', `${t.distinct} artistes différents proposés, dont ${t.alone} par un seul joueur.`]);
    return facts;
  },

  async show(player) {
    const box = document.getElementById('trends');
    let t;
    try {
      await PPTrends.sync(player);
      t = await PP.rpc('pp2027_trends', { p_token: PP.getToken() });
    } catch {
      return; // réseau coupé, ou script SQL pas encore exécuté
    }
    const list = document.getElementById('trends-list');
    const note = document.getElementById('trends-note');
    list.replaceChildren();
    if (t.players < 3) {
      note.textContent = 'Elles apparaîtront dès que 3 joueurs auront commencé leur liste.';
    } else {
      for (const [icon, text] of PPTrends.facts(t)) {
        const li = document.createElement('li');
        const i = document.createElement('span');
        i.className = 'trends-icon';
        i.setAttribute('aria-hidden', 'true');
        i.textContent = icon;
        const p = document.createElement('span');
        p.textContent = text;
        li.append(i, p);
        list.append(li);
      }
      note.textContent = `Sur les listes de ${t.players} joueurs, sans dire qui ni quels artistes.`;
    }
    box.hidden = false;
  },
};
