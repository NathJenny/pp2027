// Règles communes aux outils : clé d'un nom d'artiste et niveau selon ses fans Deezer.
// Même règle que PP.artistKey (js/player.js).
const LETTERS = { ø: 'o', œ: 'oe', æ: 'ae', ß: 'ss', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' };
export function keyOf(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[øœæßłđðþı]/g, (c) => LETTERS[c])
    .replace(/&/g, ' and ')
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, '');
}

// 1 superstar, 2 très connu, 3 connu, 4 pépite.
export const tierOf = (fans) => (fans >= 2_000_000 ? 1 : fans >= 300_000 ? 2 : fans >= 30_000 ? 3 : 4);
