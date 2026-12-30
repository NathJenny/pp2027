// PP2027 — saisie des 20 artistes, suggestions depuis la base d'artistes, points potentiels.
const MAX_PICKS = 20;
const MAX_SUGGESTIONS = 6;

const form = document.getElementById('picks-form');
const list = document.getElementById('picks-list');
const countEl = document.getElementById('picks-count');
const stateEl = document.getElementById('picks-state');
const bar = document.getElementById('progress-bar');
const hint = document.getElementById('picks-hint');
const potentialEl = document.getElementById('picks-potential');
const errorEl = document.getElementById('picks-error');
const saveBtn = document.getElementById('picks-save');

let savedPicks = [];
let busy = false;
let serverClosed = false; // la base a répondu « fermé » (horloge de l'appareil en retard)
const closed = () => serverClosed || Date.now() >= PP.DEADLINE.getTime();
const conflictBox = document.getElementById('conflict');

// ---------- Construction des 20 cases ----------
const inputs = [];
const badges = [];
const metas = [];
const rows = [];
const removeBtns = [];
for (let i = 0; i < MAX_PICKS; i += 1) {
  const li = document.createElement('li');
  const slot = PP.slotOf(i);
  li.className = slot ? `pick is-${slot}` : 'pick';
  // Titre de section avant les coups de cœur, les « seul contre tous » et les autres noms.
  const group = PP.SLOT_GROUPS.find((g) => g.start === i);
  if (group) {
    const head = document.createElement('li');
    head.className = `pick-group pick-group-${group.id}`;
    head.setAttribute('aria-hidden', 'true');
    const title = document.createElement('span');
    title.className = 'pick-group-title';
    title.textContent = group.title;
    const text = document.createElement('span');
    text.className = 'pick-group-text';
    text.textContent = group.text;
    head.append(title, text);
    list.append(head);
  }
  // Le numéro sert de poignée : on le glisse pour réordonner la liste.
  const num = document.createElement('span');
  num.className = 'pick-num';
  num.textContent = i + 1;
  num.title = 'Glisse pour déplacer';
  num.setAttribute('aria-hidden', 'true');
  const input = document.createElement('input');
  input.type = 'text';
  input.maxLength = 80;
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('aria-label', `Artiste ${i + 1}`);
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', 'suggestions');
  input.placeholder = i === 0 ? 'Tape un nom d’artiste…' : '';
  // Le nom, avec son niveau écrit en petit dessous (« Pépite · coup de cœur »).
  const field = document.createElement('div');
  field.className = 'pick-field';
  const meta = document.createElement('span');
  meta.className = 'pick-meta';
  meta.hidden = true;
  field.append(input, meta);
  const badge = document.createElement('span');
  badge.className = 'pick-points';
  badge.hidden = true;
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'pick-remove';
  remove.textContent = '×';
  remove.setAttribute('aria-label', `Supprimer l’artiste ${i + 1}`);
  remove.hidden = true;
  li.append(num, field, badge, remove);
  list.append(li);
  inputs.push(input);
  badges.push(badge);
  metas.push(meta);
  rows.push(li);
  removeBtns.push(remove);
}

// Liste de suggestions, déplacée sous la case active.
const suggestions = document.createElement('ul');
suggestions.id = 'suggestions';
suggestions.className = 'suggestions';
suggestions.setAttribute('role', 'listbox');
suggestions.hidden = true;
let suggestionItems = [];
let activeSuggestion = -1;
let suggestionInput = null;

function normalize(name) {
  return name.trim().replace(/\s+/g, ' ');
}

// Liste enregistrée : chaque nom garde sa case (les cases vides restent vides), sauf celles de la fin.
function currentPicks() {
  const picks = inputs.map((input) => normalize(input.value));
  while (picks.length && !picks[picks.length - 1]) picks.pop();
  return picks;
}

function filledCount() {
  return inputs.filter((input) => normalize(input.value)).length;
}

function normalizeSaved(picks) {
  const list = (picks || []).map((p) => normalize(p || ''));
  while (list.length && !list[list.length - 1]) list.pop();
  return list;
}

function fill(picks) {
  inputs.forEach((input, i) => {
    input.value = picks[i] || '';
  });
}

function values() {
  return inputs.map((input) => input.value);
}

function setValues(vals) {
  inputs.forEach((input, i) => {
    input.value = vals[i] || '';
  });
}

// Échange les noms de deux cases.
function swap(a, b) {
  if (a === b) return;
  const vals = values();
  [vals[a], vals[b]] = [vals[b], vals[a]];
  setValues(vals);
}

// Supprime un nom : la case se vide, les autres noms restent à leur place (chaque case a un rôle).
function removeAt(index) {
  inputs[index].value = '';
}

function isDirty() {
  return JSON.stringify(currentPicks()) !== JSON.stringify(savedPicks);
}

// Niveau d'un nom saisi : undefined tant que sa partie de la base n'est pas chargée.
const pendingLookups = new Set();
function lookup(name) {
  const artist = PPArtists.peek(name);
  if (artist === undefined) {
    const key = PP.artistKey(name);
    if (key && !pendingLookups.has(key)) {
      pendingLookups.add(key);
      PPArtists.find(name).then(() => {
        pendingLookups.delete(key);
        render();
      });
    }
  }
  return artist;
}

// Doublons (sans tenir compte des majuscules, accents ni ponctuation).
function findDuplicates() {
  const seen = new Map();
  const dupes = new Set();
  inputs.forEach((input, i) => {
    const key = PP.artistKey(input.value);
    if (!key) return;
    if (seen.has(key)) {
      dupes.add(i);
      dupes.add(seen.get(key));
    } else {
      seen.set(key, i);
    }
  });
  return dupes;
}

// ---------- Suggestions ----------
let currentResults = [];
let searchSeq = 0;
function search(query) {
  const taken = new Set(inputs.filter((el) => el !== suggestionInput).map((el) => PP.artistKey(el.value)));
  return PPArtists.search(query, taken, MAX_SUGGESTIONS);
}

function closeSuggestions() {
  suggestions.hidden = true;
  activeSuggestion = -1;
  if (suggestionInput) suggestionInput.removeAttribute('aria-activedescendant');
}

function highlight(index) {
  activeSuggestion = index;
  suggestionItems.forEach((li, i) => li.classList.toggle('is-active', i === index));
  if (suggestionInput) {
    if (index >= 0) suggestionInput.setAttribute('aria-activedescendant', suggestionItems[index].id);
    else suggestionInput.removeAttribute('aria-activedescendant');
  }
}

async function openSuggestions(input) {
  suggestionInput = input;
  const seq = (searchSeq += 1);
  const results = closed() ? [] : await search(input.value);
  // Une saisie plus récente a déjà lancé sa propre recherche.
  if (seq !== searchSeq || suggestionInput !== input) return;
  currentResults = results;
  suggestions.replaceChildren();
  suggestionItems = results.map((a, i) => {
    const li = document.createElement('li');
    li.id = `suggestion-${i}`;
    li.setAttribute('role', 'option');
    li.className = 'suggestion';
    const name = document.createElement('span');
    name.className = 'suggestion-name';
    name.textContent = a.n;
    const meta = document.createElement('span');
    meta.className = 'suggestion-meta';
    meta.textContent = a.g;
    const pts = document.createElement('span');
    pts.className = `points-tag tier-${a.t}`;
    pts.textContent = `+${PP.POINTS[a.t]}`;
    li.append(name, meta, pts);
    // mousedown plutôt que click : la case garde le focus.
    li.addEventListener('mousedown', (event) => {
      event.preventDefault();
      choose(a);
    });
    suggestions.append(li);
    return li;
  });
  if (!results.length) {
    closeSuggestions();
    return;
  }
  input.closest('.pick').append(suggestions);
  suggestions.hidden = false;
  highlight(-1);
}

function choose(artist) {
  const input = suggestionInput;
  if (!input) return;
  input.value = artist.n;
  closeSuggestions();
  render();
  const next = inputs[inputs.indexOf(input) + 1];
  if (next && !normalize(next.value)) next.focus();
}

// ---------- Affichage de l'état ----------
function render() {
  const filled = filledCount();
  const dupes = findDuplicates();
  countEl.textContent = filled;
  bar.style.width = `${(filled / MAX_PICKS) * 100}%`;

  let potential = 0;
  inputs.forEach((input, i) => {
    const name = normalize(input.value);
    input.classList.toggle('is-dup', dupes.has(i));
    input.closest('.pick').classList.toggle('is-filled', Boolean(name));
    removeBtns[i].hidden = !name || closed();
    const badge = badges[i];
    const meta = metas[i];
    const artist = name ? lookup(name) : undefined;
    if (!name || artist === undefined) {
      badge.hidden = true;
      metas[i].hidden = true;
      return;
    }
    const base = artist ? PP.POINTS[artist.t] : PP.POINTS.out;
    // Coup de cœur : toujours doublé. Seul contre tous : doublé si personne d'autre ne l'a mis (gain maximum affiché).
    const slot = PP.slotOf(i);
    const pts = slot === 'favorite' ? base * PP.FAVORITE_MULTIPLIER : slot === 'solo' ? base * PP.SOLO_MULTIPLIER : base;
    potential += dupes.has(i) ? 0 : pts;
    const tierClass = artist ? `tier-${artist.t}` : 'tier-out';
    // Seul contre tous : on affiche les points sûrs, le double est expliqué dessous.
    const shown = slot === 'solo' ? base : pts;
    badge.hidden = false;
    badge.textContent = `+${shown}`;
    badge.className = `pick-points ${tierClass}${slot ? ` is-${slot}` : ''}`;
    // Que des signes (« !!! », « ? ») : ça peut être un vrai groupe, on demande juste de vérifier.
    const oddName = !/[\p{L}\p{N}]/u.test(name);
    const level = artist ? PP.TIER_LABELS[artist.t] : `${PP.TIER_LABELS.out}${oddName ? ', nom sans lettre : vérifie-le' : ''}`;
    meta.hidden = false;
    meta.className = `pick-meta ${tierClass}`;
    meta.textContent =
      slot === 'favorite'
        ? `${level} · coup de cœur ×2`
        : slot === 'solo'
          ? `${level} · +${pts} si tu es le seul`
          : level;
    badge.title = meta.textContent;
  });
  potentialEl.textContent = potential;

  if (closed()) {
    stateEl.textContent = 'Fermé';
    stateEl.dataset.state = 'closed';
  } else if (busy) {
    stateEl.textContent = 'Enregistrement…';
    stateEl.dataset.state = 'busy';
  } else if (isDirty()) {
    stateEl.textContent = 'Non enregistré';
    stateEl.dataset.state = 'dirty';
  } else {
    stateEl.textContent = savedPicks.length ? 'Enregistré ✓' : 'Vide';
    stateEl.dataset.state = savedPicks.length ? 'saved' : 'empty';
  }
  saveBtn.hidden = closed();
}

// Fermeture pendant que la page est ouverte : on affiche la liste enregistrée, la seule qui compte.
let locked = false;
async function closeNow() {
  if (locked) return;
  const lost = isDirty();
  conflictBox.hidden = true;
  fill(savedPicks);
  lock();
  render();
  errorEl.textContent = lost
    ? 'Les pronos sont fermés. Tes dernières modifications n’ont pas été enregistrées : voici ta liste enregistrée, elle est définitive.'
    : 'Les pronos sont fermés. Ta liste enregistrée est définitive.';
  try {
    savedPicks = normalizeSaved((await PP.refresh()).picks);
    fill(savedPicks);
    render();
  } catch {
    /* hors ligne : on garde la dernière liste connue */
  }
}

function lock() {
  locked = true;
  inputs.forEach((input) => {
    input.readOnly = true;
  });
  list.classList.add('is-locked');
  closeSuggestions();
  hint.textContent = 'Les pronos sont fermés depuis le mercredi 10 mars 2027 à midi. Voici ta liste définitive.';
}

// ---------- Enregistrement ----------
const sameList = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function showConflict(other) {
  const mine = new Set(currentPicks().map(PP.artistKey));
  const theirs = new Set(other.map(PP.artistKey));
  const only = (list, set) => list.filter((name) => name && !set.has(PP.artistKey(name)));
  const plus = only(other, mine);
  const minus = only(currentPicks(), theirs);
  document.getElementById('conflict-detail').textContent = [
    plus.length ? `Seulement dans l’autre liste : ${plus.join(', ')}.` : '',
    minus.length ? `Seulement ici : ${minus.join(', ')}.` : '',
    !plus.length && !minus.length ? 'Les artistes sont les mêmes, mais pas dans les mêmes cases.' : '',
  ].filter(Boolean).join(' ');
  conflictBox.hidden = false;
  conflictBox.other = other;
}

document.getElementById('conflict-other').addEventListener('click', () => {
  conflictBox.hidden = true;
  if (closed()) { closeNow(); return; }
  savedPicks = conflictBox.other;
  fill(savedPicks);
  render();
});

document.getElementById('conflict-mine').addEventListener('click', () => {
  conflictBox.hidden = true;
  savedPicks = conflictBox.other; // le joueur a vu l'autre liste et choisit de la remplacer
  form.requestSubmit();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy) return;
  if (closed()) {
    closeNow();
    return;
  }
  closeSuggestions();
  errorEl.textContent = '';
  conflictBox.hidden = true;

  if (findDuplicates().size) {
    errorEl.textContent = 'Tu as annoncé le même artiste deux fois. Corrige les cases en rouge.';
    return;
  }

  busy = true;
  render();
  try {
    // Liste changée ailleurs depuis l'ouverture de cette page ? On prévient au lieu de l'écraser.
    const latest = normalizeSaved((await PP.refresh()).picks);
    if (!sameList(latest, savedPicks) && !sameList(latest, currentPicks())) {
      showConflict(latest);
      return;
    }
    const player = await PP.savePicks(currentPicks());
    PPTrends.sync(player); // sans attendre : ne sert qu'aux tendances de l'accueil
    savedPicks = normalizeSaved(player.picks);
    fill(savedPicks);
  } catch (err) {
    errorEl.textContent = err.message;
    if (err.code === 'closed') {
      serverClosed = true;
      closeNow();
    }
  } finally {
    busy = false;
    render();
  }
});

list.addEventListener('input', (event) => {
  errorEl.textContent = '';
  render();
  if (inputs.includes(event.target)) openSuggestions(event.target);
});

// ---------- Suppression ----------
list.addEventListener('click', (event) => {
  const index = removeBtns.indexOf(event.target);
  if (index === -1 || closed()) return;
  closeSuggestions();
  errorEl.textContent = '';
  removeAt(index);
  render();
  inputs[index].focus();
});

// ---------- Réordonner en glissant le numéro (souris et tactile) ----------
let drag = null;

function rowIndexAt(y) {
  for (let i = 0; i < rows.length; i += 1) {
    if (y < rows[i].getBoundingClientRect().bottom) return i;
  }
  return rows.length - 1;
}

list.addEventListener('pointerdown', (event) => {
  const handle = event.target.closest('.pick-num');
  if (!handle || closed()) return;
  const index = rows.indexOf(handle.closest('.pick'));
  if (index === -1 || !normalize(inputs[index].value)) return;
  event.preventDefault();
  closeSuggestions();
  if (document.activeElement) document.activeElement.blur();
  handle.setPointerCapture(event.pointerId);
  drag = { index, pointerId: event.pointerId };
  list.classList.add('is-sorting');
  rows[index].classList.add('is-dragging');
});

// On montre la case visée ; au lâcher, les deux cases échangent leur nom
// (chaque case a un rôle : rien ne change de section par accident).
list.addEventListener('pointermove', (event) => {
  if (!drag || event.pointerId !== drag.pointerId) return;
  const target = rowIndexAt(event.clientY);
  if (target === drag.target) return;
  if (drag.target !== undefined) rows[drag.target].classList.remove('is-drop-target');
  drag.target = target;
  if (target !== drag.index) rows[target].classList.add('is-drop-target');
});

function endDrag(event, cancelled) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  rows[drag.index].classList.remove('is-dragging');
  if (drag.target !== undefined) rows[drag.target].classList.remove('is-drop-target');
  list.classList.remove('is-sorting');
  if (!cancelled && drag.target !== undefined && drag.target !== drag.index) {
    swap(drag.index, drag.target);
    render();
  }
  drag = null;
}
list.addEventListener('pointerup', (event) => endDrag(event, false));
list.addEventListener('pointercancel', (event) => endDrag(event, true));

list.addEventListener('focusin', (event) => {
  if (inputs.includes(event.target) && event.target !== suggestionInput) closeSuggestions();
});

list.addEventListener('focusout', (event) => {
  if (inputs.includes(event.target)) setTimeout(() => {
    if (!inputs.includes(document.activeElement) || document.activeElement !== suggestionInput) closeSuggestions();
  }, 0);
});

list.addEventListener('keydown', (event) => {
  const index = inputs.indexOf(event.target);
  if (index === -1) return;
  const open = !suggestions.hidden && suggestionInput === event.target;

  if (open && event.key === 'ArrowDown') {
    event.preventDefault();
    highlight((activeSuggestion + 1) % suggestionItems.length);
  } else if (open && event.key === 'ArrowUp') {
    event.preventDefault();
    highlight(activeSuggestion <= 0 ? suggestionItems.length - 1 : activeSuggestion - 1);
  } else if (open && event.key === 'Escape') {
    event.preventDefault();
    closeSuggestions();
  } else if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown') && !closed()) {
    // Alt + flèche : échange le nom avec la case du dessus ou du dessous.
    event.preventDefault();
    const to = index + (event.key === 'ArrowUp' ? -1 : 1);
    if (!normalize(event.target.value) || to < 0 || to >= MAX_PICKS) return;
    closeSuggestions();
    swap(index, to);
    render();
    inputs[to].focus();
  } else if (event.key === 'Enter') {
    event.preventDefault();
    if (open && activeSuggestion >= 0) {
      choose(currentResults[activeSuggestion]);
      return;
    }
    closeSuggestions();
    // Entrée passe à la case suivante plutôt que d'envoyer le formulaire.
    if (index < MAX_PICKS - 1) inputs[index + 1].focus();
    else saveBtn.focus();
  }
});

window.addEventListener('beforeunload', (event) => {
  if (isDirty() && !closed()) event.preventDefault();
});

// ---------- Démarrage ----------
async function start() {
  const cached = PP.getPlayer();
  if (cached) {
    savedPicks = normalizeSaved(cached.picks);
    fill(savedPicks);
  }
  if (closed()) lock();
  render();

  PPArtists.splitPrefixes().then(render);

  const player = await PP.requirePlayer();
  if (player) {
    // Déjà en train de taper : on garde l'ancienne base, l'enregistrement préviendra si la liste a changé ailleurs.
    if (!isDirty()) {
      savedPicks = normalizeSaved(player.picks);
      fill(savedPicks);
    }
  }
  render();
}

// Retour sur la page : sans modification en cours, on reprend la dernière liste enregistrée.
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || busy || isDirty() || !PP.getToken()) return;
  try {
    const latest = normalizeSaved((await PP.refresh()).picks);
    if (busy || isDirty()) return;
    savedPicks = latest;
    fill(savedPicks);
    render();
  } catch {
    /* hors ligne : rien à changer */
  }
});

// Fermeture à midi même si la page est restée ouverte.
setInterval(() => {
  if (!locked && !busy && closed()) closeNow();
}, 1000);

start();
