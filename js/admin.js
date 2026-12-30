// PP2027 — admin : programmation officielle, noms à vérifier, aperçu et publication du classement.
const CODE_KEY = 'pp2027.adminCode';
const $ = (id) => document.getElementById(id);

let code = '';
let data = null;
let twint = ''; // numéro pour la relance, donné par la base

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function tag(tier) {
  const pts = tier ? PP.POINTS[tier] : PP.POINTS.out;
  return el('span', `points-tag ${tier ? `tier-${tier}` : 'tier-out'}`, `+${pts}`);
}

async function call(name, args) {
  data = await PP.rpc(name, { p_code: code, ...args });
  render();
}

// ---------- Connexion ----------
$('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('login-error').textContent = '';
  await open($('admin-code').value.trim());
});

async function open(value) {
  if (!value) {
    $('login-error').textContent = 'Entre le code admin.';
    return;
  }
  try {
    const result = await PP.results(value);
    if (!result.admin) throw PP.error('forbidden');
    code = value;
    sessionStorage.setItem(CODE_KEY, code);
    data = result;
    twint = await PP.rpc('pp2027_admin_twint', { p_code: code }).catch(() => '');
    $('login').hidden = true;
    $('admin').hidden = false;
    $('lineup-input').value = data.lineup.map((a) => a.name).join('\n');
    renderLineupPreview();
    render();
    loadMessage();
  } catch (err) {
    sessionStorage.removeItem(CODE_KEY);
    $('login-error').textContent = err.message;
  }
}

// ---------- Programmation ----------
// Niveaux cherchés dans la base découpée (data/idx), donc de façon asynchrone.
async function parseLineup() {
  const seen = new Set();
  const names = $('lineup-input').value
    .split(/\r?\n/)
    // On retire les puces (« - », « • ») et la numérotation (« 1. », « 2) »), jamais un chiffre qui fait
    // partie du nom (50 Cent, 47ter) ni le tiret de -M-.
    .map((line) => line.replace(/^\s*(?:[•*·–—]\s*|-\s+)?(?:\d{1,3}\s*[.)]\s*(?=\D))?/, '').trim().replace(/\s+/g, ' '))
    .filter((name) => !/^[-–—•*·._=\s]*$/.test(name)) // ligne vide ou de séparation
    .filter((name) => {
      const key = PP.artistKey(name);
      return key && !seen.has(key) && seen.add(key);
    });
  return Promise.all(
    names.map(async (name) => {
      const known = await PPArtists.find(name);
      return { key: PP.artistKey(name), name: known ? known.n : name, tier: known ? known.t : null };
    }),
  );
}

let previewSeq = 0;
async function renderLineupPreview() {
  const seq = (previewSeq += 1);
  const list = await parseLineup();
  if (seq !== previewSeq) return;
  const preview = $('lineup-preview');
  preview.replaceChildren();
  list.forEach((a) => {
    const li = el('li');
    li.append(tag(a.tier), el('span', null, a.name));
    if (!a.tier) li.append(el('span', 'muted', ' hors base'));
    preview.append(li);
  });
  $('lineup-save').textContent = `Enregistrer la programmation (${list.length} artistes)`;
}

$('lineup-input').addEventListener('input', renderLineupPreview);

$('lineup-save').addEventListener('click', async () => {
  $('lineup-error').textContent = '';
  try {
    await call('pp2027_admin_set_lineup', { p_lineup: await parseLineup() });
    $('lineup-save').textContent = 'Programmation enregistrée ✓';
    setTimeout(renderLineupPreview, 1500);
  } catch (err) {
    $('lineup-error').textContent = err.message;
  }
});

// ---------- Publication ----------
$('publish-btn').addEventListener('click', async () => {
  // Les non-payés disparaissent du classement : on le rappelle avant de publier.
  if (!data.published) {
    const unpaid = unpaidNames();
    if (unpaid.length && !confirm(`${unpaidWarning(unpaid)}\n\nPublier quand même ?`)) return;
  }
  try {
    await call('pp2027_admin_publish', { p_published: !data.published });
  } catch (err) {
    $('publish-text').textContent = err.message;
  }
});

const unpaidNames = () => (data.players || []).filter((p) => p.paid === false).map((p) => p.pseudo);

function unpaidWarning(unpaid) {
  if (unpaid.length === data.players.length) return 'Aucun joueur n’est marqué comme payé : le classement sera vide et la cagnotte à 0 CHF. Coche d’abord les paiements reçus.';
  return `Pas payé, donc absent${unpaid.length > 1 ? 's' : ''} du classement et des gains : ${nameList(unpaid)}.`;
}

// ---------- Affichage ----------
function render() {
  const published = data.published;
  $('publish-state').textContent = published ? 'Publié' : 'Masqué';
  $('publish-state').dataset.state = published ? 'saved' : 'dirty';
  $('publish-text').textContent = published
    ? 'Tous les joueurs voient le classement.'
    : `Toi seul vois le classement. ${data.playerCount} joueurs, ${data.lineup.length} artistes à l'affiche.`;
  $('publish-btn').textContent = published ? 'Masquer les résultats' : 'Publier les résultats';
  $('publish-btn').className = `btn ${published ? 'btn-secondary' : 'btn-primary'}`;

  const unpaid = unpaidNames();
  $('publish-warning').hidden = !unpaid.length;
  $('publish-warning').textContent = unpaid.length ? `⚠️ ${unpaidWarning(unpaid)}` : '';

  // Paiements TWINT
  const paidList = $('paid-list');
  paidList.replaceChildren();
  const players = data.players || [];
  const paidKnown = players.some((p) => 'paid' in p);
  const paidCount = players.filter((p) => p.paid).length;
  $('paid-summary').textContent = paidKnown ? `${paidCount} / ${players.length} · ${paidCount * PP.ENTRY_FEE} CHF` : '';
  if (!players.length) paidList.append(el('li', 'muted', 'Aucun joueur pour l’instant.'));
  else if (!paidKnown) paidList.append(el('li', 'muted', 'Exécute supabase/payments.sql pour activer le suivi des paiements.'));
  else {
    players.forEach((p) => {
      const li = el('li', 'paid-item');
      const label = el('label', 'paid-label');
      const box = el('input');
      box.type = 'checkbox';
      box.checked = Boolean(p.paid);
      box.addEventListener('change', async () => {
        $('paid-error').textContent = '';
        try {
          await call('pp2027_admin_set_paid', { p_pseudo: p.pseudo, p_paid: box.checked });
        } catch (err) {
          box.checked = !box.checked;
          $('paid-error').textContent = err.message;
        }
      });
      const n = (p.picks || []).filter((x) => PP.artistKey(x)).length;
      label.append(box, el('span', 'paid-name', p.pseudo), el('span', 'muted', `${n} / 20 artistes`));
      // Supprimer le joueur (définitif, après confirmation).
      const del = el('button', 'paid-delete', '×');
      del.type = 'button';
      del.title = `Supprimer ${p.pseudo}`;
      del.setAttribute('aria-label', `Supprimer le joueur ${p.pseudo}`);
      del.addEventListener('click', async () => {
        const detail = n ? ` et sa liste de ${n} artiste${n > 1 ? 's' : ''}` : '';
        if (!confirm(`Supprimer définitivement ${p.pseudo}${detail} ? Impossible d’annuler.`)) return;
        $('paid-error').textContent = '';
        del.disabled = true;
        try {
          await call('pp2027_admin_delete_player', { p_pseudo: p.pseudo });
        } catch (err) {
          del.disabled = false;
          $('paid-error').textContent = /function|schema cache/i.test(err.message)
            ? 'Exécute supabase/delete-player.sql pour activer la suppression.'
            : err.message;
        }
      });
      // Renommer le joueur.
      const edit = el('button', 'paid-delete', '✎');
      edit.type = 'button';
      edit.title = `Renommer ${p.pseudo}`;
      edit.setAttribute('aria-label', `Renommer le joueur ${p.pseudo}`);
      edit.addEventListener('click', async () => {
        const next = (prompt(`Nouveau pseudo pour ${p.pseudo} (2 à 20 caractères) :`, p.pseudo) || '').trim();
        if (!next || next === p.pseudo) return;
        $('paid-error').textContent = '';
        try {
          await call('pp2027_admin_rename_player', { p_pseudo: p.pseudo, p_new: next });
        } catch (err) {
          $('paid-error').textContent = /function|schema cache/i.test(err.message)
            ? 'Exécute supabase/admin-tools.sql pour activer le renommage.'
            : err.message;
        }
      });
      // Mot de passe oublié : l'organisateur donne un mot de passe provisoire.
      const key = el('button', 'paid-delete', '🔑');
      key.type = 'button';
      key.title = `Nouveau mot de passe pour ${p.pseudo}`;
      key.setAttribute('aria-label', `Donner un nouveau mot de passe à ${p.pseudo}`);
      key.addEventListener('click', async () => {
        const next = prompt(`Mot de passe oublié ?\nNouveau mot de passe provisoire pour ${p.pseudo} (6 caractères minimum). Ses appareils seront déconnectés ; il pourra le changer ensuite dans « Mon compte ».`) || '';
        if (!next) return;
        $('paid-error').textContent = '';
        try {
          await PP.rpc('pp2027_admin_reset_password', { p_code: code, p_pseudo: p.pseudo, p_new: next });
          $('paid-error').textContent = `Nouveau mot de passe enregistré pour ${p.pseudo} ✓`;
        } catch (err) {
          $('paid-error').textContent = /function|schema cache/i.test(err.message)
            ? 'Exécute supabase/accounts.sql pour activer les mots de passe.'
            : err.message;
        }
      });
      li.append(label, edit, key, del);
      paidList.append(li);
    });
  }

  renderReminders(players, paidKnown);
  renderPrizes();
  renderOverview(players, paidKnown);

  // Noms à vérifier
  const review = $('review-list');
  review.replaceChildren();
  const misses = PPResults.nearMisses(data);
  if (!misses.length) review.append(el('li', 'muted', 'Rien à vérifier.'));
  misses.forEach((m) => {
    const li = el('li', 'review-item');
    const text = el('div', 'review-text');
    text.append(el('strong', null, `« ${m.pick} »`), el('span', null, ` → ${m.artist.name} ?`));
    text.append(el('span', 'review-who', m.players.join(', ')));
    const btn = el('button', 'btn btn-secondary btn-small', 'Même artiste');
    btn.type = 'button';
    btn.addEventListener('click', () => call('pp2027_admin_set_alias', { p_pick_key: m.key, p_artist_key: m.artist.key }));
    li.append(text, btn);
    review.append(li);
  });

  // Correspondances validées
  const aliases = $('alias-list');
  aliases.replaceChildren();
  const lineupByKey = new Map(data.lineup.map((a) => [a.key, a]));
  const entries = Object.entries(data.aliases || {});
  if (!entries.length) aliases.append(el('li', 'muted', 'Aucune.'));
  entries.forEach(([pickKey, artistKey]) => {
    const li = el('li', 'review-item');
    const artist = lineupByKey.get(artistKey);
    li.append(el('div', 'review-text', `${pickKey} → ${artist ? artist.name : artistKey}`));
    const btn = el('button', 'btn btn-secondary btn-small', 'Annuler');
    btn.type = 'button';
    btn.addEventListener('click', () => call('pp2027_admin_set_alias', { p_pick_key: pickKey, p_artist_key: null }));
    li.append(btn);
    aliases.append(li);
  });

  const scored = PPResults.score(data);
  PPResults.render($('ranking'), scored);
  PPResults.renderAwards($('awards'), PPResults.awards(data, scored));
}

// ---------- Outils ----------
const pickCount = (p) => (p.picks || []).filter((x) => PP.artistKey(x)).length;
const nameList = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}` : names[0]);

async function copy(text, feedback, done) {
  try {
    await navigator.clipboard.writeText(text);
    feedback.textContent = done;
  } catch {
    prompt('Copie ce texte :', text);
  }
}

// ---------- Vue d'ensemble ----------
// state : 'ok' (vert), 'todo' (quelque chose à faire) ou '' (neutre).
function tile(id, value, hint, state) {
  const box = $(id);
  box.querySelector('.ov-value').textContent = value;
  box.querySelector('.ov-hint').textContent = hint;
  box.dataset.state = state || '';
}

function renderOverview(players, paidKnown) {
  const n = players.length;
  const complete = players.filter((p) => pickCount(p) >= 20).length;
  const closed = Date.now() >= PP.DEADLINE.getTime();
  tile('ov-players', String(n), n ? `${complete} avec 20 artistes` : 'Personne encore', '');

  const paid = players.filter((p) => p.paid).length;
  if (paidKnown || !n) {
    tile('ov-paid', `${paid} / ${n}`, `Cagnotte ${paid * PP.ENTRY_FEE} CHF`, n && paid < n ? 'todo' : n ? 'ok' : '');
  } else {
    tile('ov-paid', '—', 'Suivi pas activé', '');
  }

  if (closed) {
    tile('ov-deadline', 'Fermés', `${complete} / ${n} complets`, 'ok');
  } else {
    const days = Math.ceil((PP.DEADLINE.getTime() - Date.now()) / 86400000);
    tile('ov-deadline', days <= 1 ? 'Dernier jour' : `J-${days}`, n - complete ? `${n - complete} incomplet${n - complete > 1 ? 's' : ''}` : 'Tous complets', n - complete ? 'todo' : 'ok');
  }

  const toCheck = data.lineup.length ? PPResults.nearMisses(data).length : 0;
  tile('ov-results', data.published ? 'Publiés' : 'Masqués',
    !data.lineup.length ? 'Programmation à saisir'
      : `${data.lineup.length} artistes${toCheck ? ` · ${toCheck} nom${toCheck > 1 ? 's' : ''} à vérifier` : ''}`,
    data.published ? 'ok' : toCheck ? 'todo' : '');
}

// ---------- Relances ----------
function remindBlock(box, title, names, emptyText, text) {
  box.replaceChildren();
  box.append(el('h3', 'subhead', title));
  if (!names.length) {
    box.append(el('p', 'muted', emptyText));
    return;
  }
  box.append(el('p', 'remind-names', names.join(' · ')));
  const btn = el('button', 'btn btn-secondary btn-small', 'Copier la relance');
  btn.type = 'button';
  btn.addEventListener('click', () => copy(text, $('remind-feedback'), 'Relance copiée ! Colle-la dans WhatsApp.'));
  box.append(btn);
}

function renderReminders(players, paidKnown) {
  const unpaid = paidKnown ? players.filter((p) => !p.paid).map((p) => p.pseudo) : [];
  remindBlock($('remind-paid'), `Pas encore payé (${unpaid.length})`, unpaid,
    paidKnown ? 'Tout le monde a payé ✓' : 'Suivi des paiements pas encore activé.',
    `Petit rappel PP2027 💸 Il manque encore la participation de ${nameList(unpaid)}. `
      + `${PP.ENTRY_FEE} CHF par TWINT${twint ? ` au ${twint}` : ''}, avec ton pseudo dans le message. Merci !`);

  const closed = Date.now() >= PP.DEADLINE.getTime();
  const incomplete = players.filter((p) => pickCount(p) < 20);
  remindBlock($('remind-picks'), `Pronos incomplets (${closed ? 0 : incomplete.length})`,
    closed ? [] : incomplete.map((p) => `${p.pseudo} (${pickCount(p)}/20)`),
    closed ? 'Les pronos sont fermés.' : 'Tout le monde a ses 20 artistes ✓',
    `Petit rappel PP2027 🎶 ${nameList(incomplete.map((p) => p.pseudo))} : il vous reste des cases à remplir `
      + `avant le mercredi 10 mars 2027 à midi. ${PP.SITE_URL}pronos.html`);
}

// ---------- Pronos masqués ----------
$('spoiler-btn').addEventListener('click', () => {
  if (!confirm('Afficher les pronos des joueurs ? Tu vas voir les artistes qu’ils ont choisis, le classement et les gains.')) return;
  $('spoilers').hidden = false;
  $('spoiler-gate').hidden = true;
  renderPrizes();
});
$('spoiler-hide').addEventListener('click', () => {
  $('spoilers').hidden = true;
  $('spoiler-gate').hidden = false;
  renderPrizes();
  $('spoiler-gate').scrollIntoView({ block: 'center' });
});

// ---------- Gains ----------
const SHARES = [0.6, 0.25, 0.15];
const chf = (n) => `${(Math.round(n * 20) / 20).toFixed(2)} CHF`;
let prizeText = '';

function renderPrizes() {
  const pot = (data.paidCount || 0) * PP.ENTRY_FEE;
  $('prize-pot').textContent = `Cagnotte ${pot} CHF`;
  const list = $('prize-list');
  list.replaceChildren();
  const scored = PPResults.score(data);
  if (!data.lineup.length || !scored.length) {
    list.append(el('li', 'muted', data.lineup.length
      ? 'Aucun joueur n’est marqué comme payé : pas de gains à partager.'
      : 'Disponible une fois la programmation enregistrée.'));
    prizeText = '';
    $('prize-copy').hidden = true;
    return;
  }
  // Même protection que les pronos : ni noms ni points avant le clic sur « Afficher ».
  if ($('spoilers').hidden) {
    list.append(el('li', 'muted', 'Gagnants masqués. Clique sur « Afficher les pronos » pour les voir.'));
    prizeText = '';
    $('prize-copy').hidden = true;
    return;
  }
  // Joueurs à égalité : on additionne les parts des places qu'ils occupent, puis on partage.
  const winners = [];
  const byRank = new Map();
  scored.forEach((p) => byRank.set(p.rank, [...(byRank.get(p.rank) || []), p]));
  [...byRank.keys()].sort((a, b) => a - b).forEach((rank) => {
    const group = byRank.get(rank);
    let share = 0;
    for (let place = rank; place < rank + group.length; place += 1) share += SHARES[place - 1] || 0;
    if (share > 0) group.forEach((p) => winners.push({ p, rank, amount: (pot * share) / group.length, tie: group.length > 1 }));
  });
  const lines = winners.map(({ p, rank, amount, tie }) => {
    const place = `${rank === 1 ? '1er' : `${rank}e`}${tie ? ' ex æquo' : ''}`;
    const li = el('li', 'prize-item');
    li.append(el('span', 'prize-rank', place), el('span', 'paid-name', p.pseudo),
      el('span', 'muted', `${p.points} pts`), el('strong', null, chf(amount)));
    list.append(li);
    return `${place} : ${p.pseudo}, ${p.points} pts → ${chf(amount)}`;
  });
  prizeText = `PP2027 · cagnotte ${pot} CHF\n${lines.join('\n')}`;
  $('prize-copy').hidden = false;
}

$('prize-copy').addEventListener('click', async () => {
  const btn = $('prize-copy');
  await copy(prizeText, $('remind-feedback'), '');
  btn.textContent = 'Copié ✓';
  setTimeout(() => { btn.textContent = 'Copier le récapitulatif'; }, 2000);
});

// ---------- Sauvegarde ----------
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = el('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const today = () => new Date().toISOString().slice(0, 10);

$('backup-json').addEventListener('click', () => {
  const backup = {
    exportedAt: new Date().toISOString(),
    published: data.published,
    entryFee: PP.ENTRY_FEE,
    lineup: data.lineup,
    aliases: data.aliases,
    players: data.players,
  };
  download(`pp2027-sauvegarde-${today()}.json`, JSON.stringify(backup, null, 2), 'application/json');
});

$('backup-csv').addEventListener('click', () => {
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['Pseudo', 'Payé', 'Artistes', ...Array.from({ length: 20 }, (_, i) => `Artiste ${i + 1}`)];
  const rows = (data.players || []).map((p) => {
    const picks = p.picks || [];
    return [p.pseudo, p.paid ? 'oui' : 'non', pickCount(p), ...Array.from({ length: 20 }, (_, i) => picks[i] || '')];
  });
  const csv = [head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n');
  download(`pp2027-pronos-${today()}.csv`, `﻿${csv}`, 'text/csv;charset=utf-8');
});

// ---------- Message d'accueil ----------
async function loadMessage() {
  try {
    const message = await PP.rpc('pp2027_message', {});
    $('message-input').value = message || '';
    $('message-state').textContent = message ? 'Affiché' : 'Aucun';
  } catch {
    $('message-state').textContent = '';
    $('message-error').textContent = 'Exécute supabase/admin-tools.sql pour activer le message d’accueil.';
  }
}

$('message-save').addEventListener('click', async () => {
  $('message-error').textContent = '';
  try {
    const message = await PP.rpc('pp2027_admin_set_message', { p_code: code, p_message: $('message-input').value });
    $('message-input').value = message || '';
    $('message-state').textContent = message ? 'Affiché ✓' : 'Aucun';
  } catch (err) {
    $('message-error').textContent = /function|schema cache/i.test(err.message)
      ? 'Exécute supabase/admin-tools.sql pour activer le message d’accueil.'
      : err.message;
  }
});

// ---------- Changer le code admin ----------
$('code-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const next = $('new-code').value.trim();
  $('code-error').textContent = '';
  $('code-ok').hidden = true;
  if (next.length < 6) { $('code-error').textContent = 'Au moins 6 caractères.'; return; }
  if (next !== $('new-code-2').value.trim()) { $('code-error').textContent = 'Les deux codes ne sont pas pareils.'; return; }
  try {
    await PP.rpc('pp2027_admin_set_code', { p_code: code, p_new: next });
    code = next;
    sessionStorage.setItem(CODE_KEY, code);
    $('code-form').reset();
    $('code-ok').hidden = false;
  } catch (err) {
    $('code-error').textContent = /function|schema cache/i.test(err.message)
      ? 'Il faut d’abord lancer supabase/admin-code.sql dans Supabase.'
      : err.message;
  }
});

// ---------- Démarrage ----------

const saved = sessionStorage.getItem(CODE_KEY);
if (saved) {
  $('admin-code').value = saved;
  open(saved);
}
