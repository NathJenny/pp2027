// PP2027 — accueil : inscription ou connexion (pseudo + mot de passe), changement de pseudo unique,
// mot de passe du compte, compte à rebours.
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
const account = document.getElementById('account');
const accountForm = document.getElementById('account-form');
const renameBtn = document.getElementById('rename-btn');
const inviteField = document.getElementById('invite-field');
const inviteInput = document.getElementById('invite');
const authTabs = document.getElementById('auth-tabs');
const tabSignup = document.getElementById('tab-signup');
const tabLogin = document.getElementById('tab-login');
const passwordField = document.getElementById('password-field');
const passwordInput = document.getElementById('password');
const deviceHint = document.getElementById('device-hint');

// 'signup' = inscription, 'login' = connexion à un compte existant, 'rename' = changement unique.
let mode = 'signup';
let busy = false;

const LABELS = { signup: 'C’est parti', login: 'Me connecter', rename: 'Changer mon pseudo' };
const TEXTS = {
  signup: 'Choisis le pseudo qui apparaîtra au classement et un mot de passe pour retrouver tes pronos.',
  login: 'Entre ton pseudo et ton mot de passe pour retrouver tes pronos sur cet appareil.',
  rename: 'Attention : tu ne peux changer de pseudo qu’une seule fois.',
};

function showForm(nextMode, prefill) {
  mode = nextMode;
  const renaming = mode === 'rename';
  onboardingTitle.textContent = renaming ? 'Changer de pseudo' : 'Bienvenue dans le jeu';
  onboardingText.textContent = TEXTS[mode];
  onboardingText.classList.toggle('warning-text', renaming);
  submit.textContent = LABELS[mode];
  cancel.hidden = !renaming;
  authTabs.hidden = renaming;
  tabSignup.setAttribute('aria-selected', String(mode === 'signup'));
  tabLogin.setAttribute('aria-selected', String(mode === 'login'));
  inviteField.hidden = mode !== 'signup';
  passwordField.hidden = renaming;
  deviceHint.hidden = renaming;
  passwordInput.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  passwordInput.placeholder = mode === 'login' ? '' : '6 caractères minimum';
  input.autocomplete = mode === 'login' ? 'username' : 'nickname';
  error.textContent = '';
  openAccount(false);

  onboarding.hidden = false;
  home.hidden = true;
  chip.hidden = true;
  if (prefill !== undefined) input.value = prefill || '';
  passwordInput.value = '';
  input.focus();
}

tabSignup.addEventListener('click', () => showForm('signup'));
tabLogin.addEventListener('click', () => showForm('login'));

function showHome(player) {
  onboarding.hidden = true;
  home.hidden = false;
  loadPlayerCount();
  loadAnnounce();
  chip.hidden = false;
  chip.textContent = player.pseudo;
  // Inscrit avant les comptes : pas encore de mot de passe.
  protect.hidden = player.hasPassword !== false;
  renameBtn.hidden = Boolean(player.pseudoChanged);
  locked.hidden = !player.pseudoChanged;
  // Sans mot de passe, se déconnecter ferait perdre le compte : on ne le propose pas.
  accountForm.hidden = !player.hasPassword;
  showPayment(player);
}

// ---------- Participation ----------
const payDue = document.getElementById('pay-due');
const payCopy = document.getElementById('pay-copy');

// player.paid absent = script SQL pas encore exécuté : on n'affiche rien plutôt qu'une fausse information.
function showPayment(player) {
  document.getElementById('pay-ok').hidden = player.paid !== true;
  payDue.hidden = player.paid !== false;
  document.getElementById('pay-text').textContent =
    `${PP.ENTRY_FEE} CHF par TWINT${player.twint ? ` au ${player.twint}` : ''}, avec ton pseudo « ${player.pseudo} » dans le message. Sans paiement, tu ne comptes pas dans les résultats.`;
  payCopy.hidden = !player.twint;
}

payCopy.addEventListener('click', async () => {
  const { twint } = PP.getPlayer() || {};
  if (!twint) return;
  try {
    await navigator.clipboard.writeText(twint);
    payCopy.textContent = 'Numéro copié ✓';
  } catch {
    payCopy.textContent = twint;
  }
  setTimeout(() => {
    payCopy.textContent = 'Copier le numéro';
  }, 2500);
});

function validatePseudo(value) {
  if (!value) return mode === 'login' ? 'Entre ton pseudo.' : 'Choisis un pseudo pour continuer.';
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
  const password = passwordInput.value;
  if (mode !== 'rename' && !password) {
    error.textContent = 'Entre ton mot de passe.';
    passwordInput.focus();
    return;
  }
  if (mode === 'signup' && password.length < 6) {
    error.textContent = PP.ERRORS.password_too_short;
    passwordInput.focus();
    return;
  }
  const invite = inviteInput.value.trim();
  if (mode === 'signup' && !invite) {
    error.textContent = 'Entre le mot de passe du jeu, donné par l’organisateur.';
    inviteInput.focus();
    return;
  }

  busy = true;
  submit.textContent = mode === 'login' ? 'Connexion…' : 'Enregistrement…';
  try {
    let player;
    if (mode === 'rename') player = await PP.rename(pseudo);
    else if (mode === 'login') player = await PP.login(pseudo, password);
    else player = await PP.register(pseudo, invite, password);
    inviteInput.value = '';
    passwordInput.value = '';
    showHome(player);
    PPTrends.show(player);
  } catch (err) {
    if (err.code === 'unknown_player') showForm('signup', pseudo);
    error.textContent = err.message;
    if (err.code === 'bad_invite') inviteInput.focus();
    else if (err.code && err.code.startsWith('password') || err.code === 'bad_login') passwordInput.focus();
    else input.focus();
  } finally {
    busy = false;
    submit.textContent = LABELS[mode];
  }
});

input.addEventListener('input', () => {
  error.textContent = '';
});

cancel.addEventListener('click', () => showHome(PP.getPlayer()));

// ---------- Mon compte : ouvert et fermé en touchant son pseudo ----------
function openAccount(open) {
  account.hidden = !open;
  chip.setAttribute('aria-expanded', String(open));
  if (open) window.scrollTo({ top: 0, behavior: 'smooth' });
}

chip.addEventListener('click', () => openAccount(account.hidden));
document.getElementById('account-close').addEventListener('click', () => openAccount(false));
renameBtn.addEventListener('click', () => showForm('rename', PP.getPlayer().pseudo));

// ---------- Mot de passe du compte ----------
const protect = document.getElementById('protect');

// Formulaire « choisir / changer son mot de passe ».
function passwordForm(formId, inputId, errorId, buttonId, done) {
  const f = document.getElementById(formId);
  const field = document.getElementById(inputId);
  const err = document.getElementById(errorId);
  const button = document.getElementById(buttonId);
  const label = button.textContent;
  // Le pseudo, pour que le gestionnaire de mots de passe du téléphone l'enregistre avec.
  const user = f.querySelector('[autocomplete="username"]');
  field.addEventListener('input', () => {
    err.textContent = '';
  });
  f.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    if (field.value.length < 6) {
      err.textContent = PP.ERRORS.password_too_short;
      field.focus();
      return;
    }
    const player = PP.getPlayer();
    if (user && player) user.value = player.pseudo;
    button.disabled = true;
    button.textContent = 'Enregistrement…';
    try {
      const updated = await PP.setPassword(field.value);
      field.value = '';
      done(updated, err);
    } catch (e) {
      err.textContent = e.message;
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  });
}

passwordForm('protect-form', 'protect-password', 'protect-error', 'protect-submit', (player) => showHome(player));
passwordForm('account-form', 'account-password', 'account-error', 'account-submit', (player, err) => {
  showHome(player);
  err.textContent = 'Mot de passe changé ✓';
});

document.getElementById('logout-btn').addEventListener('click', () => {
  if (!window.confirm('Te déconnecter de cet appareil ? Tu pourras revenir avec ton pseudo et ton mot de passe.')) return;
  const player = PP.getPlayer();
  PP.forget();
  showForm('login', player ? player.pseudo : '');
});

// ---------- Nombre de joueurs ----------
// Commencé = au moins un artiste enregistré (listes finies comprises). Fini = les 20 cases remplies.
const playersStats = document.getElementById('players-stats');
const playersCount = document.getElementById('players-count');
let countLoaded = false;
const pot = document.getElementById('pot');

async function loadPlayerCount() {
  if (countLoaded) return;
  countLoaded = true;
  try {
    const [data, progress] = await Promise.all([
      PP.results(),
      PP.rpc('pp2027_progress', { p_token: PP.getToken() }),
    ]);
    const started = progress.filter((p) => p.count > 0).length;
    const done = progress.filter((p) => p.count >= 20).length;
    const total = progress.length;
    document.getElementById('started-count').textContent = `${started} / ${total}`;
    document.getElementById('started-label').textContent = started > 1 ? 'ont commencé leurs pronos' : 'a commencé ses pronos';
    document.getElementById('done-count').textContent = `${done} / ${total}`;
    document.getElementById('done-label').textContent = done > 1 ? 'ont fini leurs 20 artistes' : 'a fini ses 20 artistes';
    playersStats.hidden = started === 0;
    playersCount.textContent = 'Personne n’a encore commencé ses pronos. À toi de lancer le jeu !';
    playersCount.hidden = started > 0;
    if (typeof data.paidCount === 'number' && data.paidCount > 0) {
      pot.textContent = `Cagnotte : ${data.paidCount * PP.ENTRY_FEE} CHF`;
      pot.hidden = false;
    }
  } catch {
    countLoaded = false;
  }
}

// ---------- Message de l'organisateur ----------
const announce = document.getElementById('announce');
async function loadAnnounce() {
  try {
    const message = await PP.rpc('pp2027_message', {});
    announce.textContent = message || '';
    announce.hidden = !message;
  } catch {
    announce.hidden = true;
  }
}

// ---------- Invitation ----------
// Message prêt à envoyer (WhatsApp, SMS…). Le mot de passe n'y figure pas : on l'envoie à part.
const inviteBtn = document.getElementById('invite-btn');
const inviteFeedback = document.getElementById('invite-feedback');
const INVITE_TEXT = 'Je te défie aux pronos du Paléo 2027 ! Devine 20 artistes de la programmation, 10 CHF la participation, la cagnotte va aux 3 meilleurs. Je t’envoie le mot de passe du jeu à part.';

inviteBtn.addEventListener('click', async () => {
  inviteFeedback.textContent = '';
  if (navigator.share) {
    try {
      await navigator.share({ title: 'PP2027', text: INVITE_TEXT, url: PP.SITE_URL });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(`${INVITE_TEXT}\n${PP.SITE_URL}`);
    inviteFeedback.textContent = 'Message copié ! Colle-le dans WhatsApp, puis envoie le mot de passe à part.';
  } catch {
    inviteFeedback.textContent = `Envoie ce lien à tes amis : ${PP.SITE_URL}`;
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
async function start() {
  const cached = PP.getPlayer();
  if (!PP.getToken() || !cached) {
    showForm('signup', PP.getLegacyPseudo());
    return;
  }
  showHome(cached);
  // Pseudo touché depuis une autre page.
  if (window.location.hash === '#compte') {
    openAccount(true);
    window.history.replaceState(null, '', window.location.pathname);
  }
  try {
    const player = await PP.refresh();
    showHome(player);
    PPTrends.show(player);
  } catch (err) {
    if (err.code === 'unknown_player') showForm('login', cached.pseudo);
    // Hors ligne : on garde l'affichage du dernier état connu.
  }
}

start();
