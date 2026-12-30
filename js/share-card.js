// PP2027 — image à partager (WhatsApp, Instagram…) pour les 5 premiers du classement.
const PPShare = {
  MAX_RANK: 5,
  FONT: "'Segoe UI', system-ui, -apple-system, Roboto, sans-serif",

  place(rank) {
    return rank === 1 ? '1re' : `${rank}e`;
  },

  // Réduit la taille jusqu'à ce que le texte tienne dans la largeur.
  text(ctx, value, x, y, size, weight, color, maxWidth) {
    let s = size;
    do {
      ctx.font = `${weight} ${s}px ${PPShare.FONT}`;
      s -= 2;
    } while (s > 20 && ctx.measureText(value).width > maxWidth);
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  },

  // player = une ligne de PPResults.score(). Renvoie un canvas 1080 × 1350.
  draw(player, total) {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext('2d');
    const red = '#ff4d4d';
    const dark = '#121212';
    const width = 920;
    ctx.fillStyle = dark;
    ctx.fillRect(0, 0, 1080, 1350);
    ctx.fillStyle = red;
    ctx.fillRect(0, 0, 1080, 760);

    PPShare.text(ctx, 'PP2027 · LE CLASSEMENT', 80, 120, 36, 800, dark, width);
    PPShare.text(ctx, `${PPShare.place(player.rank)} place`, 74, 400, 230, 900, dark, width);
    PPShare.text(ctx, player.pseudo, 78, 560, 110, 800, dark, width);
    PPShare.text(ctx, `sur ${total} joueurs`, 80, 660, 46, 600, dark, width);

    const n = player.hits.length;
    PPShare.text(ctx, `${player.points}`, 80, 930, 130, 900, '#fff', 400);
    PPShare.text(ctx, player.points > 1 ? 'points' : 'point', 80, 990, 40, 600, '#a0a0a0', 400);
    PPShare.text(ctx, `${n}`, 560, 930, 130, 900, '#fff', 400);
    PPShare.text(ctx, n > 1 ? 'artistes justes' : 'artiste juste', 560, 990, 40, 600, '#a0a0a0', 440);

    if (n) {
      PPShare.text(ctx, 'Mes meilleurs coups', 80, 1072, 34, 700, red, width);
      player.hits.slice(0, 3).forEach((h, i) => {
        PPShare.text(ctx, `${h.name}  +${h.points}`, 80, 1126 + i * 52, 40, 700, '#fff', width);
      });
    }
    PPShare.text(ctx, PP.SITE_URL.replace(/^https:\/\/|\/$/g, ''), 80, 1280, 34, 600, '#a0a0a0', width);
    return canvas;
  },

  // Affiche la carte et ses boutons si le joueur est dans les 5 premiers (égalités comprises).
  show(box, players, me) {
    const player = players.find((p) => p.pseudo === me);
    if (!player || player.rank > PPShare.MAX_RANK || !player.points) return;
    const canvas = PPShare.draw(player, players.length);
    canvas.className = 'share-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `${PPShare.place(player.rank)} place, ${player.points} points, ${player.hits.length} artistes justes`);
    const button = document.getElementById('share-btn');
    box.querySelector('.share-holder').replaceChildren(canvas);
    box.hidden = false;
    // L'image est prête avant le clic : sur iPhone, le partage doit partir directement du clic.
    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], 'pp2027.png', { type: 'image/png' });
      const canShare = navigator.canShare && navigator.canShare({ files: [file] });
      button.textContent = canShare ? 'Partager mon résultat' : 'Télécharger l’image';
      button.disabled = false;
      button.addEventListener('click', async () => {
        if (canShare) {
          try {
            await navigator.share({ files: [file] });
            return;
          } catch (err) {
            if (err && err.name === 'AbortError') return;
          }
        }
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = file.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      });
    }, 'image/png');
  },
};
