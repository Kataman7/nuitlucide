// Accueil de Nuit Lucide. Le sujet commence par un prompt : on y tape une année,
// 2046, puis elle s'efface. Reste le hall endormi, que la lampe du visiteur réveille.
// Rien de lourd ici : la 3D ne se charge qu'en entrant dans le musée.
import { creerLampe, mouvementReduit } from './lampe.js';
import { ecouterCode } from './code.js';
import { alea, auHasard } from './hasard.js';

// 1) Remontée des erreurs navigateur vers le journal admin.
const report = (payload) =>
  navigator.sendBeacon?.('/api/logs/client', new Blob([JSON.stringify(payload)], { type: 'application/json' }));
globalThis.addEventListener('error', (e) =>
  report({ message: e.message, source: e.filename, ligne: e.lineno, page: location.pathname, pile: e.error?.stack }));
globalThis.addEventListener('unhandledrejection', (e) =>
  report({ message: String(e.reason?.message ?? e.reason), page: location.pathname, pile: e.reason?.stack }));

// 2) Langue FR/EN.
export const DICT = {
  fr: {
    skip: 'Aller aux portes du musée',
    offline: 'Connexion perdue : tu restes sur la version enregistrée.',
    message: 'Tes souvenirs du futur s’effacent.',
    pitch: 'Le musée des réussites de l’Humanité, de 2006 à 2046. La nuit, ses souvenirs dorment dans le noir. Ta lampe les réveille.',
    entrer: 'Entrer dans le musée',
    visite: 'Visite sans 3D',
    horaires: 'Ouvert de 16 h 39 à 8 h 01. La 3D se charge quand tu entres.',
    passer: 'Passer l’intro',
    machine: 'La machine à souvenirs',
    jury: 'Pour le jury',
    credits: 'Crédits',
    legal: 'Mentions légales',
    privacy: 'Confidentialité',
    planche: 'Planche de style',
    switch: 'English',
    pleinFeu: 'Il est 16 h 39 : tout le musée s’allume.',
    hasard: 'Ou laisse le hasard choisir un souvenir',
    hasardTire: 'Le hasard a tiré',
    hasardVoir: 'Aller le voir',
    hasardTroisD: 'Dans le musée en 3D',
    hasardRate: 'Le hasard n’a rien trouvé. Réessaie dans un instant.',
    bande: 'Voir la bande-annonce, 47 secondes',
    bandeTitre: 'La bande-annonce du musée',
    fermer: 'Fermer',
  },
  en: {
    skip: 'Skip to the museum doors',
    offline: 'Connection lost: you are using the saved version.',
    message: 'Your memories of the future are fading.',
    pitch: 'The museum of humanity’s achievements, from 2006 to 2046. At night, its memories sleep in the dark. Your torch wakes them up.',
    entrer: 'Enter the museum',
    visite: 'Visit without 3D',
    horaires: 'Open from 4:39 pm to 8:01 am. The 3D loads when you enter.',
    passer: 'Skip intro',
    machine: 'The memory machine',
    jury: 'For the jury',
    credits: 'Credits',
    legal: 'Legal notice',
    privacy: 'Privacy',
    planche: 'Style sheet',
    switch: 'Français',
    pleinFeu: 'It is 4:39 pm: the whole museum lights up.',
    hasard: 'Or let chance pick a memory',
    hasardTire: 'Chance picked',
    hasardVoir: 'Go and see it',
    hasardTroisD: 'In the 3D museum',
    hasardRate: 'Chance found nothing. Try again in a moment.',
    bande: 'Watch the trailer, 47 seconds',
    bandeTitre: 'The museum trailer',
    fermer: 'Close',
  },
};

// 3 ter) La bande-annonce : sur notre domaine de médias, créée seulement au clic, jamais
// lue toute seule. Les noms de fichiers changent avec leur contenu (cache d'un an).
export const BANDE_ANNONCE = {
  video: 'https://medias.nuitlucide.fr/videos/trailer.bda807e639.mp4',
  affiche: 'https://medias.nuitlucide.fr/videos/trailer-affiche.021cc3d5bb.jpg',
  sousTitres: 'https://medias.nuitlucide.fr/videos/trailer.d2bef734f3.vtt',
};

export function ouvrirBandeAnnonce(doc, media = BANDE_ANNONCE) {
  const dialogue = doc.getElementById('bande-annonce');
  const zone = doc.getElementById('bande-video');
  if (!zone.querySelector('video')) {
    const video = doc.createElement('video');
    video.controls = true;
    video.preload = 'none';
    video.poster = media.affiche;
    video.width = 1280;
    video.height = 720;
    video.setAttribute('playsinline', '');
    // Sans « anonymous », la piste de sous-titres d'un autre domaine ne se charge pas.
    video.setAttribute('crossorigin', 'anonymous');
    const source = Object.assign(doc.createElement('source'), { src: media.video, type: 'video/mp4' });
    const piste = Object.assign(doc.createElement('track'), { kind: 'captions', srclang: 'fr', label: 'Français', src: media.sousTitres, default: true });
    video.append(source, piste);
    zone.append(video);
  }
  if (typeof dialogue.showModal === 'function') dialogue.showModal();
  else dialogue.setAttribute('open', '');
  return zone.querySelector('video');
}

export function fermerBandeAnnonce(doc) {
  const dialogue = doc.getElementById('bande-annonce');
  doc.querySelector('#bande-video video')?.pause?.();
  if (typeof dialogue.close === 'function') dialogue.close();
  else dialogue.removeAttribute('open');
}

// 3 bis) Un souvenir au hasard : le mode aléatoire du musée. Les données ne se chargent
// qu'au clic, pour garder le premier écran léger.
export async function souvenirAuHasard(doc, { charger = () => fetch('/api/musee').then((r) => r.json()), hasard = alea } = {}) {
  const sortie = doc.getElementById('hasard-resultat');
  const dict = DICT[doc.documentElement.lang] ?? DICT.fr;
  sortie.hidden = false;
  try {
    const oeuvre = auHasard((await charger()).oeuvres, hasard());
    if (!oeuvre) throw new Error('vide');
    const lien = (href, texte, classe) => Object.assign(doc.createElement('a'), { href, textContent: texte, className: classe });
    const phrase = doc.createElement('span');
    phrase.textContent = `${dict.hasardTire} « ${oeuvre.titre} » (${oeuvre.type === 'futur' ? `vers ${oeuvre.annee}` : oeuvre.annee}).`;
    sortie.replaceChildren(phrase, ' ', lien(`/visite#oeuvre-${oeuvre.id}`, dict.hasardVoir, 'bouton-second'), ' ', lien(`/musee/#oeuvre-${oeuvre.id}`, dict.hasardTroisD, ''));
    return oeuvre;
  } catch {
    sortie.textContent = dict.hasardRate;
    return null;
  }
}

const lireStockage = (zone, cle) => {
  try {
    return globalThis[zone]?.getItem(cle) ?? null;
  } catch {
    return null;
  }
};
const ecrireStockage = (zone, cle, valeur) => {
  try {
    globalThis[zone]?.setItem(cle, valeur);
  } catch {
    // Stockage bloqué (navigation privée stricte) : la préférence ne sera pas retenue.
  }
};

export function setLang(lang) {
  const dict = DICT[lang] ?? DICT.fr;
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = dict[el.dataset.i18n] ?? el.textContent; });
  const b = document.getElementById('langue');
  b.textContent = dict.switch;
  b.lang = lang === 'fr' ? 'en' : 'fr';
  ecrireStockage('localStorage', 'lang', lang); // préférence technique : exemptée de consentement
}

// 3) L'intro « 2046 » : l'année est tapée, puis ses traits s'amincissent et disparaissent.
export const TEMPS = { depart: 500, frappe: 280, tenue: 1000, effacement: 2300, final: 900 };
export const ANNEE = '2046';

export function creerIntro(hall, { attendre = (ms) => new Promise((r) => setTimeout(r, ms)), reduit = false } = {}) {
  const annee = hall.querySelector('#annee-intro');
  let fini = false;

  function terminer() {
    if (fini) return;
    fini = true;
    hall.dataset.phase = 'final';
    ecrireStockage('sessionStorage', 'nl-intro', 'vue');
  }

  async function jouer() {
    if (reduit) return terminer();
    hall.dataset.phase = 'intro';
    const etapes = [
      () => attendre(TEMPS.depart),
      ...[...ANNEE].map((chiffre) => async () => {
        annee.textContent += chiffre;
        await attendre(TEMPS.frappe);
      }),
      () => attendre(TEMPS.tenue),
      () => {
        hall.dataset.phase = 'efface';
        annee.setAttribute('data-efface', '');
        return attendre(TEMPS.effacement);
      },
      () => {
        hall.dataset.phase = 'final';
        return attendre(TEMPS.final);
      },
    ];
    for (const etape of etapes) {
      if (fini) return;
      await etape();
    }
    terminer();
  }

  return { jouer, terminer, get fini() { return fini; } };
}

// 4) « Ouvert de 16 h 39 » : taper 1639 n'importe où allume tout le musée (www/code.js).
export { ecouterCode };

// 5) Le message laissé dans la console, pour qui ouvre le capot.
export function messageConsole(sortie = console) {
  sortie.info('Tu as oublié ton adresse mail ? Elle n’est pas ici.\nLe gardien, lui, se souvient d’une heure : 16 h 39. Tape-la sur l’accueil.');
}

export function demarrer(doc = document) {
  const hall = doc.getElementById('hall');
  const reduit = mouvementReduit();
  const lampe = creerLampe(hall, { rayon: 260 });
  const intro = creerIntro(hall, { reduit });
  const annonce = doc.getElementById('annonce');

  doc.getElementById('passer').addEventListener('click', () => {
    intro.terminer();
    doc.getElementById('portes').focus();
  });
  hall.querySelector('.accueil-texte').addEventListener('focusin', () => intro.terminer());
  doc.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') intro.terminer();
  });
  ecouterCode(doc, '1639', () => {
    intro.terminer();
    lampe.toutEclairer();
    annonce.textContent = DICT[doc.documentElement.lang]?.pleinFeu ?? DICT.fr.pleinFeu;
  });

  doc.getElementById('hasard').addEventListener('click', () => void souvenirAuHasard(doc));
  const ouvrirBande = doc.getElementById('ouvrir-bande');
  ouvrirBande.hidden = false;
  ouvrirBande.addEventListener('click', () => ouvrirBandeAnnonce(doc));
  doc.getElementById('fermer-bande').addEventListener('click', () => fermerBandeAnnonce(doc));
  // Échap ferme la boîte nativement : la vidéo s'arrête aussi.
  doc.getElementById('bande-annonce').addEventListener('close', () => doc.querySelector('#bande-video video')?.pause?.());
  doc.getElementById('langue').addEventListener('click', () => setLang(doc.documentElement.lang === 'fr' ? 'en' : 'fr'));
  setLang(lireStockage('localStorage', 'lang') ?? 'fr');

  const banner = doc.getElementById('hors-ligne');
  const syncOnline = () => { banner.hidden = navigator.onLine; };
  globalThis.addEventListener('online', syncOnline);
  globalThis.addEventListener('offline', syncOnline);
  syncOnline();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

  messageConsole();
  if (lireStockage('sessionStorage', 'nl-intro') === 'vue') intro.terminer();
  else void intro.jouer();
  return { lampe, intro };
}

if (globalThis.document?.getElementById('hall')?.classList.contains('accueil')) demarrer();
