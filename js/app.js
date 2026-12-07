// PP2027 — accueil : onboarding (pseudo) puis compte à rebours.
const onboarding = document.getElementById('onboarding');
const home = document.getElementById('home');
const form = document.getElementById('onboarding-form');
const input = document.getElementById('pseudo');
const error = document.getElementById('pseudo-error');
const chip = document.getElementById('player-chip');

function showOnboarding() {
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
}

function validatePseudo(value) {
  if (!value) return 'Choisis un pseudo pour continuer.';
  if (value.length < 2) return 'Ton pseudo doit faire au moins 2 caractères.';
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
  PP.setPseudo(pseudo);
  showHome(pseudo);
});

input.addEventListener('input', () => {
  error.textContent = '';
});

chip.addEventListener('click', showOnboarding);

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
  showOnboarding();
}
