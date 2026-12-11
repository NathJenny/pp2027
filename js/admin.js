// PP2027 — admin : programmation officielle, noms à vérifier, aperçu et publication du classement.
const CODE_KEY = 'pp2027.adminCode';
const $ = (id) => document.getElementById(id);

let code = '';
let data = null;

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
    $('login').hidden = true;
    $('admin').hidden = false;
    $('lineup-input').value = data.lineup.map((a) => a.name).join('\n');
    renderLineupPreview();
    render();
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
    .map((line) => line.replace(/^[\s\-•*\d.)]+/, '').trim().replace(/\s+/g, ' '))
    .filter(Boolean)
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
  try {
    await call('pp2027_admin_publish', { p_published: !data.published });
  } catch (err) {
    $('publish-text').textContent = err.message;
  }
});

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
      li.append(label, del);
      paidList.append(li);
    });
  }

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
