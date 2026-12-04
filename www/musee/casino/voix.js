// La voix du croupier : sous-titres toujours, son si le visiteur l'a laissé allumé, et une
// enveloppe (ouverture de la bouche, 30 valeurs par seconde) que suit la mâchoire de l'automate.
// Les répliques enregistrées viennent d'un manifeste ; sans lui, la mâchoire suit le texte.

export const FREQUENCE = 30;
// Les répliques et leur texte exact (les sous-titres), dans l'ordre de la table.
export const REPLIQUES = {
  accueil: 'Bienvenue à la table des souvenirs. Faites vos jeux.',
  mise: 'Combien misez-vous ?',
  'rien-ne-va-plus': 'Rien ne va plus.',
  melange: 'Je mélange le sabot.',
  carte: 'Carte ?',
  encore: 'Encore une ?',
  'vingt-et-un': 'Vingt et un !',
  blackjack: 'Blackjack ! Les souvenirs paient trois contre deux.',
  'croupier-tire': 'Le croupier tire.',
  'croupier-reste': 'Le croupier reste.',
  'croupier-saute': 'Le croupier saute. La table paie.',
  'joueur-saute': 'Vous sautez. La maison garde la mise.',
  gagne: 'Vous gagnez. La table vous paie.',
  perd: 'La banque gagne… cette fois.',
  egalite: 'Égalité. Votre mise vous revient.',
  double: 'Doublé. Une seule carte, pas une de plus.',
  'sans-jetons': 'Plus de jetons ? Réveillez un souvenir, il vous en rapportera.',
  banque: 'Ici, la banque gagne toujours : elle vous fait découvrir.',
  'a-vous': 'À vous.',
  'joueur-suivant': 'Joueur suivant.',
  attente: 'On attend les autres joueurs.',
  'au-revoir': 'Au revoir. Que la lampe vous garde.',
  jackpot: 'Jackpot ! La machine a réveillé une légende.',
  flop: 'Le flop.',
  tournant: 'Le tournant.',
  riviere: 'La rivière.',
  abattage: 'Abattage.',
};

// Les répliques que le croupier dit encore (retours de Gaspard : il parle moins) ; les autres se taisent.
export const ESSENTIELLES = new Set(['accueil', 'a-vous', 'blackjack', 'gagne', 'perd', 'egalite', 'joueur-saute', 'croupier-saute', 'double', 'jackpot', 'sans-jetons', 'flop', 'tournant', 'riviere', 'abattage']);

const VOYELLES = /[aeiouyàâäéèêëîïôöùûüœæ]/i;

// Enveloppe tirée du texte : une syllabe à peu près toutes les 70 ms, bouche ouverte sur les voyelles.
export function enveloppeTexte(texte, frequence = FREQUENCE) {
  const lettres = [...String(texte ?? '')];
  const parLettre = 0.065;
  const n = Math.max(1, Math.ceil(lettres.length * parLettre * frequence));
  const env = new Array(n).fill(0);
  for (let i = 0; i < n; i += 1) {
    const ch = lettres[Math.min(lettres.length - 1, Math.floor(i / (parLettre * frequence)))] ?? ' ';
    if (VOYELLES.test(ch)) env[i] = 0.85;
    else if (/[a-zç]/i.test(ch)) env[i] = 0.3;
    else env[i] = 0;
  }
  // lissage léger : la mâchoire ne claque pas
  return env.map((v, i) => Math.round(((env[i - 1] ?? v) + 2 * v + (env[i + 1] ?? v)) * 25) / 100);
}

// Amplitude à t secondes dans une enveloppe (0 hors de la réplique), sans allocation.
export function amplitudeA(env, t, frequence = FREQUENCE) {
  if (!env || t < 0) return 0;
  const i = Math.floor(t * frequence);
  return i < env.length ? env[i] : 0;
}

export async function chargerManifeste(url, recuperer = globalThis.fetch) {
  if (!url || !recuperer) return {};
  try {
    const r = await recuperer(url);
    return r.ok ? await r.json() : {};
  } catch {
    return {};
  }
}

// La voix : une réplique à la fois (la nouvelle remplace l'ancienne), sous-titrée.
// lecteur : le son partagé du musée ({ actif, jouer(url) }) ; à défaut, un contexte Web Audio.
export function creerVoix({ manifeste = {}, contexte = null, lecteur = null, sousTitre = () => {}, recuperer = globalThis.fetch, son = true, essentielles = null } = {}) {
  let actuelle = null;
  let debut = 0;
  let source = null;
  let actif = son;
  const tampons = new Map();

  let audio = null;
  // la file du musée peut faire attendre la réplique : la mâchoire part quand la lecture commence
  let enFile = false;
  let recaler = false;
  let enCours = null;
  // La file de voix du musée : une seule voix à la fois, et c'est elle qui affiche le sous-titre quand la
  // réplique commence. Une voix refusée tout de suite (réglage « Voix », file pleine) : le casino affiche
  // lui-même le sous-titre et la mâchoire suit le texte.
  async function direParLaFile(entree, n, texte) {
    enFile = true;
    let refusee = false;
    try {
      enCours = lecteur.dire({ url: entree.url, texte, duree: entree.duree, priorite: 'croupier' });
      let tenue = false;
      Promise.resolve(enCours).then(
        () => (tenue = true),
        () => (tenue = true),
      );
      await null;
      const r = await enCours;
      refusee = tenue && (r === null || r === undefined);
    } catch {
      refusee = true;
    }
    if (n !== numero) return;
    if (refusee) sousTitre(texte);
    recaler = true;
  }
  async function jouerSon(entree, n) {
    if (!actif || !entree?.url) return;
    if (lecteur?.jouer) {
      audio?.pause?.();
      audio = lecteur.actif === false ? null : lecteur.jouer(entree.url);
      return;
    }
    if (!contexte || !recuperer) return;
    try {
      if (!tampons.has(entree.url)) {
        const r = await recuperer(entree.url);
        tampons.set(entree.url, await contexte.decodeAudioData(await r.arrayBuffer()));
      }
      // une réplique plus récente a pris la parole entre-temps : on se tait
      if (n !== numero) return;
      source?.stop?.();
      source = contexte.createBufferSource();
      source.buffer = tampons.get(entree.url);
      source.connect(contexte.destination);
      source.start();
    } catch {
      // le son est un plus : les sous-titres et la mâchoire continuent sans lui
    }
  }

  let numero = 0;
  return {
    get actif() {
      return actif;
    },
    basculer() {
      actif = !actif;
      if (!actif) {
        source?.stop?.();
        audio?.pause?.();
        enCours?.pause?.();
      }
      return actif;
    },
    // Dit une réplique (id du manifeste ou de REPLIQUES), ou un texte libre (conseil, commentaire).
    dire(id, t, texteLibre = null) {
      const entree = manifeste[id];
      const texte = texteLibre ?? entree?.texte ?? REPLIQUES[id];
      if (!texte || (!texteLibre && essentielles && !essentielles.has(id))) return null;
      numero += 1;
      const env = !texteLibre && entree?.enveloppe?.length ? entree.enveloppe : enveloppeTexte(texte);
      actuelle = { id, texte, env, duree: Math.max(entree?.duree ?? 0, env.length / FREQUENCE) };
      debut = t;
      if (!texteLibre && lecteur?.dire && entree?.url && actif && lecteur.actif !== false) {
        enCours?.pause?.();
        void direParLaFile(entree, numero, texte);
      } else {
        sousTitre(texte);
        if (!texteLibre) void jouerSon(entree, numero);
      }
      return actuelle;
    },
    // À chaque image : l'ouverture de la bouche ; la réplique finie, le sous-titre reste 2 s puis s'efface.
    amplitude(t) {
      if (!actuelle) return 0;
      if (recaler) {
        debut = t;
        recaler = false;
        enFile = false;
      }
      // en attente dans la file : bouche fermée, le sous-titre est déjà là
      if (enFile) return 0;
      const ecoule = t - debut;
      if (ecoule > actuelle.duree + 2) {
        actuelle = null;
        sousTitre(null);
        return 0;
      }
      return amplitudeA(actuelle.env, ecoule);
    },
    get parle() {
      return actuelle;
    },
    taire() {
      source?.stop?.();
      audio?.pause?.();
      enCours?.pause?.();
      actuelle = null;
      sousTitre(null);
    },
  };
}
