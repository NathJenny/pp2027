// PP2027 — saisie et enregistrement des 20 artistes.
const MAX_PICKS = 20;

const form = document.getElementById('picks-form');
const list = document.getElementById('picks-list');
const countEl = document.getElementById('picks-count');
const stateEl = document.getElementById('picks-state');
const bar = document.getElementById('progress-bar');
const hint = document.getElementById('picks-hint');
const errorEl = document.getElementById('picks-error');
const saveBtn = document.getElementById('picks-save');

let savedPicks = [];
let busy = false;
const closed = () => Date.now() >= PP.DEADLINE.getTime();

// ---------- Construction des 20 cases ----------
const inputs = [];
for (let i = 0; i < MAX_PICKS; i += 1) {
  const li = document.createElement('li');
  li.className = 'pick';
  const num = document.createElement('span');
  num.className = 'pick-num';
  num.textContent = i + 1;
  num.setAttribute('aria-hidden', 'true');
  const input = document.createElement('input');
  input.type = 'text';
  input.maxLength = 80;
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('aria-label', `Artiste ${i + 1}`);
  input.placeholder = i === 0 ? 'Nom de l’artiste' : '';
  li.append(num, input);
  list.append(li);
  inputs.push(input);
}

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

function isDirty() {
  return JSON.stringify(currentPicks()) !== JSON.stringify(savedPicks);
}

// Doublons (sans tenir compte des majuscules ni des accents).
function findDuplicates() {
  const seen = new Map();
  const dupes = new Set();
  inputs.forEach((input, i) => {
    const key = normalize(input.value)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '');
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

// ---------- Affichage de l'état ----------
function render() {
  const picks = currentPicks();
  const dupes = findDuplicates();
  countEl.textContent = picks.length;
  bar.style.width = `${(picks.length / MAX_PICKS) * 100}%`;
  inputs.forEach((input, i) => {
    input.classList.toggle('is-dup', dupes.has(i));
    input.closest('.pick').classList.toggle('is-filled', Boolean(normalize(input.value)));
  });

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
  hint.textContent = 'Les pronos sont fermés depuis le mercredi 10 mars 2027 à midi. Voici ta liste définitive.';
}

// ---------- Enregistrement ----------
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy || closed()) return;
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

list.addEventListener('input', () => {
  errorEl.textContent = '';
  render();
});

// Entrée passe à la case suivante plutôt que d'envoyer le formulaire.
list.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  const index = inputs.indexOf(event.target);
  if (index === -1) return;
  event.preventDefault();
  if (index < MAX_PICKS - 1) inputs[index + 1].focus();
  else saveBtn.focus();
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

  const player = await PP.requirePlayer();
  if (player && !isDirty()) {
    savedPicks = player.picks || [];
    fill(savedPicks);
  } else if (player) {
    savedPicks = player.picks || [];
  }
  render();
}

start();
