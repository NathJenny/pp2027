// PP2027 — base d'artistes découpée par préfixe (data/idx/<préfixe>.json, voir tools/build-index.mjs).
// On ne télécharge que le petit fichier du préfixe tapé : la base peut compter des centaines de milliers d'artistes.
// Chaque fichier est trié du plus populaire au moins populaire.
const PPArtists = {
  _split: null, // préfixes de 2 lettres découpés en préfixes de 3 lettres
  _files: new Map(), // nom de fichier -> Promise<artistes>
  _loaded: new Map(), // nom de fichier -> artistes
  failed: false, // un fichier n'a pas pu être lu (réseau) : « absent de la base » n'est alors pas sûr

  splitPrefixes() {
    if (!PPArtists._split) {
      PPArtists._split = fetch('data/idx/_split.json')
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((list) => new Set(list))
        .catch(() => {
          PPArtists.failed = true;
          return new Set();
        });
    }
    return PPArtists._split;
  },

  // Fichier qui contient les artistes dont le nom (ou un mot du nom) commence par `key`.
  async fileFor(key) {
    if (!key) return null;
    if (key.length === 1) return key; // nom d'une seule lettre (-M-)
    const split = await PPArtists.splitPrefixes();
    const two = key.slice(0, 2);
    return split.has(two) && key.length >= 3 ? key.slice(0, 3) : two;
  },

  load(file) {
    if (!file || !/^[a-z0-9]{1,3}$/.test(file)) return Promise.resolve([]);
    if (!PPArtists._files.has(file)) {
      const promise = fetch(`data/idx/${file}.json`)
        // 404 : aucun artiste ne commence par ce préfixe.
        .then((r) => (r.ok ? r.json() : r.status === 404 ? [] : Promise.reject(r.status)))
        .catch(() => {
          PPArtists.failed = true;
          return [];
        })
        .then((rows) => {
          const list = rows.map(([n, t, g]) => ({
            n,
            t,
            g,
            k: PP.artistKey(n),
            words: n.split(/[\s\-–/]+/).map(PP.artistKey).filter(Boolean),
          }));
          PPArtists._loaded.set(file, list);
          return list;
        });
      PPArtists._files.set(file, promise);
    }
    return PPArtists._files.get(file);
  },

  // Recherche exacte (sans accents, majuscules ni ponctuation). null = absent de la base.
  async find(name) {
    const key = PP.artistKey(name);
    const list = await PPArtists.load(await PPArtists.fileFor(key));
    return list.find((a) => a.k === key) || null;
  },

  // Même chose sans attendre : undefined tant que le fichier n'est pas chargé.
  peek(name) {
    const key = PP.artistKey(name);
    if (key && !/[a-z0-9]/.test(key)) return null; // « !!! » : jamais dans la base
    if (!key || !PPArtists._split || !PPArtists._splitSet) return undefined;
    const two = key.slice(0, 2);
    const file = key.length > 1 && PPArtists._splitSet.has(two) && key.length >= 3 ? key.slice(0, 3) : two;
    const list = PPArtists._loaded.get(file);
    if (!list) return undefined;
    return list.find((a) => a.k === key) || null;
  },

  // Suggestions : d'abord les noms qui commencent par la saisie, puis ceux dont un mot commence par la saisie.
  async search(query, taken, max) {
    const q = PP.artistKey(query);
    if (!q) return [];
    const list = await PPArtists.load(await PPArtists.fileFor(q));
    const starts = [];
    const words = [];
    for (const a of list) {
      if (taken.has(a.k)) continue;
      if (a.k.startsWith(q)) {
        starts.push(a);
        if (starts.length >= max) break;
      } else if (words.length < max && a.words.some((w) => w.startsWith(q))) {
        words.push(a);
      }
    }
    return [...starts, ...words].slice(0, max);
  },
};

// Garde une copie synchrone des préfixes découpés pour peek().
PPArtists.splitPrefixes().then((set) => {
  PPArtists._splitSet = set;
});
