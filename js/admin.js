// PP2027 — admin : programmation officielle, noms à vérifier, aperçu et publication du classement.
const CODE_KEY = 'pp2027.adminCode';
const $ = (id) => document.getElementById(id);

let code = '';
let data = null;
let artistByKey = new Map();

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
function parseLineup() {
  const seen = new Set();
  return $('lineup-input').value
    .split(/\r?\n/)
    .map((line) => line.replace(/^[\s\-•*\d.)]+/, '').trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .map((name) => {
      const key = PP.artistKey(name);
      const known = artistByKey.get(key);
      return { key, name: known ? known.n : name, tier: known ? known.t : null };
    })
    .filter((a) => a.key && !seen.has(a.key) && seen.add(a.key));
}

function renderLineupPreview() {
  const list = parseLineup();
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
    await call('pp2027_admin_set_lineup', { p_lineup: parseLineup() });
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

  PPResults.render($('ranking'), PPResults.score(data));
}

// ---------- Démarrage ----------
PP.loadArtists().then((rows) => {
  artistByKey = new Map(rows.map((a) => [a.k, a]));
  if (data) renderLineupPreview();
});

const saved = sessionStorage.getItem(CODE_KEY);
if (saved) {
  $('admin-code').value = saved;
  open(saved);
}
