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
const closed = () => Date.now() >= PP.DEADLINE.getTime();

// ---------- Construction des 20 cases ----------
const inputs = [];
const badges = [];
const rows = [];
const removeBtns = [];
for (let i = 0; i < MAX_PICKS; i += 1) {
  const li = document.createElement('li');
  li.className = i < PP.FAVORITES ? 'pick is-favorite' : 'pick';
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
  const badge = document.createElement('span');
  badge.className = 'pick-points';
  badge.hidden = true;
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'pick-remove';
  remove.textContent = '×';
  remove.setAttribute('aria-label', `Supprimer l’artiste ${i + 1}`);
  remove.hidden = true;
  li.append(num, input, badge, remove);
  list.append(li);
  inputs.push(input);
  badges.push(badge);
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

function currentPicks() {
  return inputs.map((input) => normalize(input.value)).filter(Boolean);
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

// Déplace le nom de la case `from` vers la case `to` (les autres glissent d'un cran).
function move(from, to) {
  if (from === to) return;
  const vals = values();
  const [item] = vals.splice(from, 1);
  vals.splice(to, 0, item);
  setValues(vals);
}

// Supprime un nom : les suivants remontent, les cases vides restent en bas.
function removeAt(index) {
  const vals = values();
  vals.splice(index, 1);
  vals.push('');
  setValues(vals);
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
    if (key.length >= 2 && !pendingLookups.has(key)) {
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
  const picks = currentPicks();
  const dupes = findDuplicates();
  countEl.textContent = picks.length;
  bar.style.width = `${(picks.length / MAX_PICKS) * 100}%`;

  let potential = 0;
  inputs.forEach((input, i) => {
    const name = normalize(input.value);
    input.classList.toggle('is-dup', dupes.has(i));
    input.closest('.pick').classList.toggle('is-filled', Boolean(name));
    removeBtns[i].hidden = !name || closed();
    const badge = badges[i];
    const artist = name ? lookup(name) : undefined;
    if (!name || artist === undefined) {
      badge.hidden = true;
      return;
    }
    const base = artist ? PP.POINTS[artist.t] : PP.POINTS.out;
    const favorite = i < PP.FAVORITES;
    const pts = favorite ? base * PP.FAVORITE_MULTIPLIER : base;
    potential += dupes.has(i) ? 0 : pts;
    badge.hidden = false;
    badge.textContent = `+${pts}`;
    badge.className = `pick-points points-tag ${artist ? `tier-${artist.t}` : 'tier-out'}${favorite ? ' is-favorite' : ''}`;
    const label = artist ? PP.TIER_LABELS[artist.t] : 'Hors base : pari audacieux';
    badge.title = favorite ? `${label}, coup de cœur : points doublés` : label;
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

function lock() {
  inputs.forEach((input) => {
    input.readOnly = true;
  });
  list.classList.add('is-locked');
  closeSuggestions();
  hint.textContent = 'Les pronos sont fermés depuis le mercredi 10 mars 2027 à midi. Voici ta liste définitive.';
}

// ---------- Enregistrement ----------
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy || closed()) return;
  closeSuggestions();
  errorEl.textContent = '';

  if (findDuplicates().size) {
    errorEl.textContent = 'Tu as annoncé le même artiste deux fois. Corrige les cases en rouge.';
    return;
  }

  busy = true;
  render();
  try {
    const player = await PP.savePicks(currentPicks());
    savedPicks = player.picks;
    fill(savedPicks);
  } catch (err) {
    errorEl.textContent = err.message;
    if (err.code === 'closed') lock();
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
  // Le focus va sur la case qui a pris la place, ou sur la première case vide.
  const target = normalize(inputs[index].value) ? inputs[index] : inputs[currentPicks().length];
  if (target) target.focus();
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

list.addEventListener('pointermove', (event) => {
  if (!drag || event.pointerId !== drag.pointerId) return;
  // On ne dépose pas un nom après les cases vides.
  const last = Math.max(0, currentPicks().length - 1);
  const target = Math.min(rowIndexAt(event.clientY), last);
  if (target === drag.index) return;
  rows[drag.index].classList.remove('is-dragging');
  move(drag.index, target);
  drag.index = target;
  rows[target].classList.add('is-dragging');
  render();
});

function endDrag(event) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  rows[drag.index].classList.remove('is-dragging');
  list.classList.remove('is-sorting');
  drag = null;
}
list.addEventListener('pointerup', endDrag);
list.addEventListener('pointercancel', endDrag);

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
    // Alt + flèche : déplace le nom vers le haut ou le bas.
    event.preventDefault();
    const to = index + (event.key === 'ArrowUp' ? -1 : 1);
    if (!normalize(event.target.value) || to < 0 || to >= currentPicks().length) return;
    closeSuggestions();
    move(index, to);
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
    savedPicks = cached.picks || [];
    fill(savedPicks);
  }
  if (closed()) lock();
  render();

  PPArtists.splitPrefixes().then(render);

  const player = await PP.requirePlayer();
  if (player) {
    const dirty = isDirty();
    savedPicks = player.picks || [];
    if (!dirty) fill(savedPicks);
  }
  render();
}

start();
