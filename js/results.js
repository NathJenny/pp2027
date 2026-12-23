// PP2027 — calcul des points et du classement à partir de la programmation officielle.
// Utilisé par la page Classement et par l'admin (mêmes règles des deux côtés).
const PPResults = {
  // data = réponse de pp2027_results : { lineup: [{key, name, tier}], aliases: {pickKey: artistKey}, players: [{pseudo, picks}] }
  score(allData) {
    const data = PPResults.paidOnly(allData);
    const lineup = new Map((data.lineup || []).map((a) => [a.key, a]));
    const aliases = data.aliases || {};

    const players = (data.players || []).map((p) => {
      const hits = new Map(); // un artiste ne compte qu'une fois par joueur
      const misses = [];
      (p.picks || []).forEach((pick, index) => {
        const key = PP.artistKey(pick);
        if (!key) return; // case laissée vide
        const artist = lineup.get(key) || lineup.get(aliases[key]);
        if (artist) {
          if (!hits.has(artist.key)) {
            // Rôle de la case : coup de cœur (1-3), seul contre tous (4-6) ou normale.
            const slot = PP.slotOf(index);
            hits.set(artist.key, {
              key: artist.key,
              name: artist.name,
              pick,
              tier: artist.tier,
              favorite: slot === 'favorite',
              soloSlot: slot === 'solo',
              base: PPResults.points(artist),
            });
          }
        } else {
          misses.push(pick);
        }
      });
      return { pseudo: p.pseudo, picks: (p.picks || []).filter((x) => PP.artistKey(x)), hits, misses };
    });

    // Nombre de joueurs ayant mis chaque artiste de l'affiche dans leur liste.
    const finders = new Map();
    for (const p of players) for (const key of p.hits.keys()) finders.set(key, (finders.get(key) || 0) + 1);

    for (const p of players) {
      for (const h of p.hits.values()) {
        // Case « seul contre tous » (4-6) et seul joueur à avoir mis ce nom (il faut au moins 2 joueurs) : points doublés.
        h.solo = h.soloSlot && players.length > 1 && finders.get(h.key) === 1;
        h.points = h.base * (h.favorite ? PP.FAVORITE_MULTIPLIER : h.solo ? PP.SOLO_MULTIPLIER : 1);
      }
      p.hits = [...p.hits.values()].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'fr'));
      p.points = p.hits.reduce((sum, h) => sum + h.points, 0);
    }

    // Classement : plus de points d'abord, puis plus d'artistes justes ; égalité parfaite = même rang.
    players.sort((a, b) => b.points - a.points || b.hits.length - a.hits.length || a.pseudo.localeCompare(b.pseudo, 'fr'));
    players.forEach((p, i) => {
      const prev = players[i - 1];
      p.rank = prev && prev.points === p.points && prev.hits.length === p.hits.length ? prev.rank : i + 1;
    });
    return players;
  },

  // Seuls les joueurs qui ont payé comptent : classement, gains, trophées et bonus « seul contre tous ».
  // Côté joueurs, la base n'envoie déjà que ceux-là (sans le champ paid).
  paidOnly(data) {
    return { ...data, players: (data.players || []).filter((p) => p.paid !== false) };
  },

  points(artist) {
    return artist.tier ? PP.POINTS[artist.tier] : PP.POINTS.out;
  },

  // Trophées du soir des résultats. players = résultat de score(data).
  awards(allData, players) {
    const data = PPResults.paidOnly(allData);
    const lineup = new Map((data.lineup || []).map((a) => [a.key, a]));
    const aliases = data.aliases || {};
    const plural = (n, one, many) => (n > 1 ? many : one);
    const rarity = (tier) => (tier ? tier : 5); // hors base = le plus rare
    const awards = [];

    // Popularité des choix (un artiste compte une fois par joueur).
    const picks = new Map(); // clé -> { name, count, inLineup }
    for (const p of data.players || []) {
      const seen = new Set();
      for (const pick of p.picks || []) {
        const raw = PP.artistKey(pick);
        if (!raw) continue;
        const artist = lineup.get(raw) || lineup.get(aliases[raw]);
        const key = artist ? artist.key : raw;
        if (seen.has(key)) continue;
        seen.add(key);
        const entry = picks.get(key) || { name: artist ? artist.name : pick, count: 0, inLineup: Boolean(artist) };
        entry.count += 1;
        picks.set(key, entry);
      }
    }
    const byCount = [...picks.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'fr'));

    const top = byCount[0];
    if (top && top.count > 1) {
      awards.push({
        icon: '🎯',
        title: 'L’artiste le plus choisi',
        text: `${top.name}, choisi par ${top.count} joueurs… ${top.inLineup ? 'et bien à l’affiche !' : 'mais pas à l’affiche.'}`,
      });
    }

    // Qui a trouvé quoi.
    const finders = new Map(); // clé -> { hit, who: [] }
    for (const p of players) {
      for (const h of p.hits) {
        const entry = finders.get(h.key) || { hit: h, who: [] };
        entry.who.push(p.pseudo);
        finders.set(h.key, entry);
      }
    }
    const found = [...finders.values()];

    const rarest = [...found].sort((a, b) => rarity(b.hit.tier) - rarity(a.hit.tier) || a.who.length - b.who.length)[0];
    if (rarest) {
      const label = rarest.hit.tier ? PP.TIER_LABELS[rarest.hit.tier].toLowerCase() : 'hors base';
      awards.push({
        icon: '🔍',
        title: 'L’artiste le moins connu trouvé',
        text: `${rarest.hit.name} (${label}), trouvé par ${rarest.who.join(', ')}.`,
      });
    }

    const genius = found
      .filter((f) => f.who.length === 1)
      .sort((a, b) => b.hit.base - a.hit.base || a.hit.name.localeCompare(b.hit.name, 'fr'))[0];
    if (genius && players.length > 1) {
      awards.push({
        icon: '💡',
        title: 'Coup de génie',
        text: `${genius.who[0]} est le seul à avoir vu venir ${genius.hit.name}.`,
      });
    }

    const forgotten = (data.lineup || [])
      .filter((a) => !finders.has(a.key))
      .sort((a, b) => rarity(a.tier) - rarity(b.tier) || a.name.localeCompare(b.name, 'fr'))[0];
    if (forgotten && picks.size) {
      awards.push({ icon: '👻', title: 'Le grand oublié', text: `Personne n’a parié sur ${forgotten.name}.` });
    }

    // Pas deux fois le même nom : si l'artiste le plus choisi est déjà un flop, on prend le suivant.
    const flop = byCount.find((a) => !a.inLineup && !(a === top && top.count > 1));
    if (flop && flop.count > 1 && (data.lineup || []).length) {
      awards.push({
        icon: '💥',
        title: 'Le gros flop',
        text: `${flop.name} : ${flop.count} joueurs y croyaient, mais pas le Paléo.`,
      });
    }

    const best = (score) =>
      players
        .map((p) => ({ p, n: score(p) }))
        .filter((x) => x.n > 0)
        .sort((a, b) => b.n - a.n || a.p.rank - b.p.rank)[0];

    const gems = best((p) => p.hits.filter((h) => rarity(h.tier) >= 4).length);
    if (gems) {
      awards.push({
        icon: '💎',
        title: 'Roi des pépites',
        text: `${gems.p.pseudo}, avec ${gems.n} ${plural(gems.n, 'pépite trouvée', 'pépites trouvées')}.`,
      });
    }

    const heart = best((p) => p.hits.filter((h) => h.favorite).reduce((sum, h) => sum + h.points, 0));
    if (heart) {
      awards.push({
        icon: '♥',
        title: 'Le cœur qui a vu juste',
        text: `${heart.p.pseudo} : ${heart.n} points grâce à ses coups de cœur.`,
      });
    }

    const last = players[players.length - 1];
    if (last && players.length > 2 && last.rank > 3) {
      awards.push({ icon: '🍺', title: 'Lanterne rouge', text: `${last.pseudo} : la bière est offerte !` });
    }
    return awards;
  },

  renderAwards(container, awards) {
    container.replaceChildren();
    for (const a of awards) container.append(PPResults.awardCard(a));
  },

  awardCard(a) {
    const card = document.createElement('div');
    card.className = 'award';
    const icon = document.createElement('span');
    icon.className = 'award-icon';
    icon.textContent = a.icon;
    icon.setAttribute('aria-hidden', 'true');
    const body = document.createElement('div');
    const title = document.createElement('p');
    title.className = 'award-title';
    title.textContent = a.title;
    const text = document.createElement('p');
    text.className = 'award-text';
    text.textContent = a.text;
    body.append(title, text);
    card.append(icon, body);
    return card;
  },

  // Vrais noms trop différents du nom de scène pour être rapprochés tout seuls (proposés à l'admin, jamais imposés).
  OTHER_NAMES: { matthieuchedid: 'm', mathieuchedid: 'm', mmatthieuchedid: 'm', matthieuchedidm: 'm' },

  // Nom « à l'oreille » : sans « et / and / & », lettres doublées, ni variantes d'écriture (ph/f, ck/k, y/i, e final).
  looseKey(name) {
    const words = String(name || '').replace(/[&+]/g, ' ').split(/\s+/).filter((w) => !/^(et|and|und|y)$/i.test(w));
    return PP.artistKey(words.join(' '))
      .replace(/ph/g, 'f')
      .replace(/ck|qu|c(?![eihy])/g, 'k')
      .replace(/y/g, 'i')
      .replace(/ie/g, 'i')
      .replace(/([a-z])\1+/g, '$1')
      .replace(/e$/, '');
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
      const loose = PPResults.looseKey(entry.pick);
      for (const a of lineup) {
        // Deux comparaisons : lettre à lettre, puis « à l'oreille » (Fredy Gibs = Freddie Gibbs).
        const size = Math.min(entry.key.length, a.key.length);
        const typed = PPResults.distance(entry.key, a.key);
        const contains = size >= 4 && (a.key.includes(entry.key) || entry.key.includes(a.key));
        const looseName = PPResults.looseKey(a.name);
        const heard = PPResults.distance(loose, looseName);
        const heardSize = Math.min(loose.length, looseName.length);
        const d = Math.min(
          typed <= (size < 3 ? 0 : Math.max(1, Math.floor(size / 5))) || contains ? typed : Infinity,
          heardSize >= 4 && heard <= Math.floor(heardSize / 5) ? heard : Infinity,
          PPResults.OTHER_NAMES[entry.key] === a.key ? 0 : Infinity,
        );
        if (d < Infinity && (!best || d < best.d)) best = { artist: a, d };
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
      container.append(el('p', 'muted', 'Personne dans le classement : aucun paiement enregistré.'));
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
          const bonus = [h.favorite ? `♥ ×${PP.FAVORITE_MULTIPLIER}` : '', h.solo ? `seul à l’avoir trouvé ×${PP.SOLO_MULTIPLIER}` : '']
            .filter(Boolean)
            .join(' · ');
          item.append(el('span', null, h.name));
          if (bonus) item.append(el('span', 'hit-bonus', bonus));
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

  // Nombre de fautes entre deux noms : lettre ajoutée, oubliée, changée, ou deux voisines inversées (Stromea).
  distance(a, b) {
    if (a === b) return 0;
    let before = [];
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i += 1) {
      const row = [i];
      for (let j = 1; j <= b.length; j += 1) {
        row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
      }
      before = prev;
      prev = row;
    }
    return prev[b.length];
  },
};
