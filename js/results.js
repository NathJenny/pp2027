// PP2027 — calcul des points et du classement à partir de la programmation officielle.
// Utilisé par la page Classement et par l'admin (mêmes règles des deux côtés).
const PPResults = {
  // data = réponse de pp2027_results : { lineup: [{key, name, tier}], aliases: {pickKey: artistKey}, players: [{pseudo, picks}] }
  score(data) {
    const lineup = new Map((data.lineup || []).map((a) => [a.key, a]));
    const aliases = data.aliases || {};

    const players = (data.players || []).map((p) => {
      const hits = new Map(); // un artiste ne compte qu'une fois par joueur
      const misses = [];
      for (const pick of p.picks || []) {
        const key = PP.artistKey(pick);
        const artist = lineup.get(key) || lineup.get(aliases[key]);
        if (artist) {
          if (!hits.has(artist.key)) {
            hits.set(artist.key, { name: artist.name, pick, tier: artist.tier, points: PPResults.points(artist) });
          }
        } else {
          misses.push(pick);
        }
      }
      const hitList = [...hits.values()].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'fr'));
      return {
        pseudo: p.pseudo,
        picks: p.picks || [],
        hits: hitList,
        misses,
        points: hitList.reduce((sum, h) => sum + h.points, 0),
      };
    });

    // Classement : plus de points d'abord, puis plus d'artistes justes ; égalité parfaite = même rang.
    players.sort((a, b) => b.points - a.points || b.hits.length - a.hits.length || a.pseudo.localeCompare(b.pseudo, 'fr'));
    players.forEach((p, i) => {
      const prev = players[i - 1];
      p.rank = prev && prev.points === p.points && prev.hits.length === p.hits.length ? prev.rank : i + 1;
    });
    return players;
  },

  points(artist) {
    return artist.tier ? PP.POINTS[artist.tier] : PP.POINTS.out;
  },

  // Noms tapés par les joueurs qui ressemblent à un artiste de la programmation sans être identiques
  // (faute de frappe, nom raccourci…). L'admin décide s'il s'agit du même artiste.
  nearMisses(data) {
    const lineup = data.lineup || [];
    const lineupKeys = new Set(lineup.map((a) => a.key));
    const aliases = data.aliases || {};
    const seen = new Map();
    for (const p of data.players || []) {
      for (const pick of p.picks || []) {
        const key = PP.artistKey(pick);
        if (!key || lineupKeys.has(key) || aliases[key]) continue;
        const entry = seen.get(key) || { key, pick, players: [] };
        entry.players.push(p.pseudo);
        seen.set(key, entry);
      }
    }
    const result = [];
    for (const entry of seen.values()) {
      let best = null;
      for (const a of lineup) {
        const d = PPResults.distance(entry.key, a.key);
        const tolerance = Math.max(1, Math.floor(Math.min(entry.key.length, a.key.length) / 5));
        const contains = Math.min(entry.key.length, a.key.length) >= 4 && (a.key.includes(entry.key) || entry.key.includes(a.key));
        if ((d <= tolerance || contains) && (!best || d < best.d)) best = { artist: a, d };
      }
      if (best) result.push({ ...entry, artist: best.artist });
    }
    return result.sort((a, b) => b.players.length - a.players.length);
  },

  // Affiche le podium et le classement complet dans container. me = pseudo du joueur courant.
  render(container, players, me) {
    container.replaceChildren();
    const el = (tag, cls, text) => {
      const node = document.createElement(tag);
      if (cls) node.className = cls;
      if (text !== undefined) node.textContent = text;
      return node;
    };

    if (!players.length) {
      container.append(el('p', 'muted', 'Aucun joueur pour l’instant.'));
      return;
    }

    // Podium : les 3 premiers rangs.
    const podium = el('ol', 'podium');
    players.filter((p) => p.rank <= 3).forEach((p) => {
      const li = el('li', `podium-step rank-${p.rank}`);
      li.append(el('span', 'podium-rank', p.rank === 1 ? '1er' : `${p.rank}e`));
      li.append(el('span', 'podium-name', p.pseudo));
      li.append(el('span', 'podium-points', `${p.points} pts`));
      podium.append(li);
    });
    container.append(podium);

    // Classement complet, chaque ligne se déplie pour montrer les artistes justes.
    const list = el('ol', 'ranking');
    players.forEach((p) => {
      const li = el('li', 'ranking-row');
      if (me && p.pseudo === me) li.classList.add('is-me');
      const details = el('details');
      const summary = el('summary');
      summary.append(el('span', 'ranking-rank', p.rank));
      summary.append(el('span', 'ranking-name', p.pseudo));
      summary.append(el('span', 'ranking-hits', `${p.hits.length} / ${p.picks.length}`));
      summary.append(el('span', 'ranking-points', `${p.points} pts`));
      details.append(summary);

      const body = el('div', 'ranking-body');
      if (p.hits.length) {
        const hits = el('ul', 'hit-list');
        p.hits.forEach((h) => {
          const item = el('li');
          item.append(el('span', `points-tag ${h.tier ? `tier-${h.tier}` : 'tier-out'}`, `+${h.points}`));
          item.append(el('span', null, h.name));
          hits.append(item);
        });
        body.append(hits);
      } else {
        body.append(el('p', 'muted', 'Aucun artiste juste.'));
      }
      if (p.misses.length) {
        body.append(el('p', 'miss-list', `Pas à l’affiche : ${p.misses.join(', ')}`));
      }
      details.append(body);
      li.append(details);
      list.append(li);
    });
    container.append(list);
  },

  // Distance de Levenshtein (nombre de lettres à changer).
  distance(a, b) {
    if (a === b) return 0;
    const row = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i += 1) {
      let prev = row[0];
      row[0] = i;
      for (let j = 1; j <= b.length; j += 1) {
        const tmp = row[j];
        row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = tmp;
      }
    }
    return row[b.length];
  },
};
