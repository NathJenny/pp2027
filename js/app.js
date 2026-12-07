// PP2027 — accueil : onboarding (pseudo), changement de pseudo unique, compte à rebours.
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

// 'first' = premier choix du pseudo, 'rename' = changement unique.
let mode = 'first';

function showForm(nextMode) {
  mode = nextMode;
  const renaming = mode === 'rename';
  onboardingTitle.textContent = renaming ? 'Changer de pseudo' : 'Bienvenue dans le jeu';
  onboardingText.textContent = renaming
    ? 'Attention : tu ne peux changer de pseudo qu’une seule fois.'
    : 'Choisis le pseudo qui apparaîtra au classement.';
  onboardingText.classList.toggle('warning-text', renaming);
  submit.textContent = renaming ? 'Changer mon pseudo' : 'C’est parti';
  cancel.hidden = !renaming;
  error.textContent = '';
  locked.hidden = true;

  onboarding.hidden = false;
  home.hidden = true;
  chip.hidden = true;
  input.value = PP.getPseudo();
  input.focus();
}

function showHome(pseudo) {
  onboarding.hidden = true;
  home.hidden = false;
  chip.hidden = false;
  chip.textContent = pseudo;
  chip.title = PP.canChangePseudo() ? 'Changer de pseudo (une seule fois)' : 'Pseudo déjà changé';
}

function validatePseudo(value) {
  if (!value) return 'Choisis un pseudo pour continuer.';
  if (value.length < 2) return 'Ton pseudo doit faire au moins 2 caractères.';
  if (mode === 'rename' && value === PP.getPseudo()) return 'C’est déjà ton pseudo.';
  return '';
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const pseudo = input.value.trim().replace(/\s+/g, ' ');
  const message = validatePseudo(pseudo);
  error.textContent = message;
  if (message) {
    input.focus();
    return;
  }
  if (mode === 'rename') {
    PP.changePseudo(pseudo);
  } else {
    PP.setPseudo(pseudo);
  }
  showHome(pseudo);
});

input.addEventListener('input', () => {
  error.textContent = '';
});

cancel.addEventListener('click', () => showHome(PP.getPseudo()));

chip.addEventListener('click', () => {
  if (PP.canChangePseudo()) {
    showForm('rename');
  } else {
    locked.hidden = !locked.hidden;
  }
});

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
const pseudo = PP.getPseudo();
if (pseudo) {
  showHome(pseudo);
} else {
  showForm('first');
}
