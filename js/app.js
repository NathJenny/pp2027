// PP2027 — accueil : inscription (pseudo), changement de pseudo unique, compte à rebours.
const onboarding = document.getElementById('onboarding');
const onboardingTitle = document.getElementById('onboarding-title');
const onboardingText = document.getElementById('onboarding-text');
const home = document.getElementById('home');
const form = document.getElementById('onboarding-form');
const input = document.getElementById('pseudo');
const error = document.getElementById('pseudo-error');
const submit = document.getElementById('pseudo-submit');
const cancel = document.getElementById('pseudo-cancel');
const locked = document.getElementById('pseudo-locked');
const chip = document.getElementById('player-chip');
const inviteField = document.getElementById('invite-field');
const inviteInput = document.getElementById('invite');

// 'first' = inscription, 'rename' = changement unique.
let mode = 'first';
let busy = false;

function submitLabel() {
  return mode === 'rename' ? 'Changer mon pseudo' : 'C’est parti';
}

function showForm(nextMode, prefill) {
  mode = nextMode;
  const renaming = mode === 'rename';
  onboardingTitle.textContent = renaming ? 'Changer de pseudo' : 'Bienvenue dans le jeu';
  onboardingText.textContent = renaming
    ? 'Attention : tu ne peux changer de pseudo qu’une seule fois.'
    : 'Choisis le pseudo qui apparaîtra au classement.';
  onboardingText.classList.toggle('warning-text', renaming);
  submit.textContent = submitLabel();
  cancel.hidden = !renaming;
  inviteField.hidden = renaming;
  error.textContent = '';
  locked.hidden = true;

  onboarding.hidden = false;
  home.hidden = true;
  chip.hidden = true;
  input.value = prefill || '';
  input.focus();
}

function showHome(player) {
  onboarding.hidden = true;
  home.hidden = false;
  loadPlayerCount();
  chip.hidden = false;
  chip.textContent = player.pseudo;
  chip.title = player.pseudoChanged ? 'Pseudo déjà changé' : 'Changer de pseudo (une seule fois)';
}

function validatePseudo(value) {
  if (!value) return 'Choisis un pseudo pour continuer.';
  if (value.length < 2) return PP.ERRORS.pseudo_too_short;
  const player = PP.getPlayer();
  if (mode === 'rename' && player && value === player.pseudo) return PP.ERRORS.same_pseudo;
  return '';
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy) return;
  const pseudo = input.value.trim().replace(/\s+/g, ' ');
  const message = validatePseudo(pseudo);
  error.textContent = message;
  if (message) {
    input.focus();
    return;
  }
  const invite = inviteInput.value.trim();
  if (mode === 'first' && !invite) {
    error.textContent = 'Entre le mot de passe du jeu, donné par l’organisateur.';
    inviteInput.focus();
    return;
  }

  busy = true;
  submit.textContent = 'Enregistrement…';
  try {
    const player = mode === 'rename' ? await PP.rename(pseudo) : await PP.register(pseudo, invite);
    inviteInput.value = '';
    showHome(player);
  } catch (err) {
    if (err.code === 'unknown_player') {
      showForm('first', pseudo);
    }
    error.textContent = err.message;
    (err.code === 'bad_invite' ? inviteInput : input).focus();
  } finally {
    busy = false;
    submit.textContent = submitLabel();
  }
});

input.addEventListener('input', () => {
  error.textContent = '';
});

cancel.addEventListener('click', () => showHome(PP.getPlayer()));

chip.addEventListener('click', () => {
  const player = PP.getPlayer();
  if (player && !player.pseudoChanged) {
    showForm('rename', player.pseudo);
  } else {
    locked.hidden = !locked.hidden;
  }
});

// ---------- Nombre de joueurs ----------
// Seuls comptent les joueurs qui ont déjà inscrit au moins un artiste.
const playersCount = document.getElementById('players-count');
let countLoaded = false;

async function loadPlayerCount() {
  if (countLoaded) return;
  countLoaded = true;
  try {
    const data = await PP.results();
    const n = data.pickedCount;
    if (typeof n !== 'number') return;
    playersCount.textContent = n === 0
      ? 'Personne n’a encore fait ses pronos. À toi de lancer le jeu !'
      : `${n} joueur${n > 1 ? 's ont' : ' a'} déjà fait ${n > 1 ? 'leurs' : 'ses'} pronos.`;
    playersCount.hidden = false;
  } catch {
    countLoaded = false;
  }
}

// ---------- Compte à rebours ----------
const units = {};
document.querySelectorAll('[data-unit]').forEach((el) => {
  units[el.dataset.unit] = el;
});
const countdown = document.getElementById('countdown');
const closed = document.getElementById('countdown-closed');

function pad(n) {
  return String(n).padStart(2, '0');
}

function tick() {
  const remaining = PP.DEADLINE.getTime() - Date.now();
  if (remaining <= 0) {
    countdown.hidden = true;
    closed.hidden = false;
    return false;
  }
  const totalSeconds = Math.floor(remaining / 1000);
  units.days.textContent = Math.floor(totalSeconds / 86400);
  units.hours.textContent = pad(Math.floor((totalSeconds % 86400) / 3600));
  units.minutes.textContent = pad(Math.floor((totalSeconds % 3600) / 60));
  units.seconds.textContent = pad(totalSeconds % 60);
  return true;
}

if (tick()) {
  const timer = setInterval(() => {
    if (!tick()) clearInterval(timer);
  }, 1000);
}

// ---------- Démarrage ----------
async function start() {
  const cached = PP.getPlayer();
  if (!PP.getToken() || !cached) {
    showForm('first', PP.getLegacyPseudo());
    return;
  }
  showHome(cached);
  try {
    showHome(await PP.refresh());
  } catch (err) {
    if (err.code === 'unknown_player') showForm('first', cached.pseudo);
    // Hors ligne : on garde l'affichage du dernier état connu.
  }
}

start();
