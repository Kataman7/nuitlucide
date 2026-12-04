// La langue des pages du musée (visite sans 3D, machine) : français par défaut, anglais au
// choix, avec la même préférence que l'accueil (localStorage « lang »). Seule l'interface
// change de langue ; les cartels des œuvres restent en français, et la page le dit.
// Un modèle peut citer un attribut de son élément : « {total} » lit data-total.

export const CLE_LANGUE = 'lang';

// Chaque clé : [français, anglais].
export const TEXTES_PAGES = {
  switch: ['English', 'Français'],
  accueil: ['Accueil', 'Home'],
  musee3d: ['Le musée en 3D', 'The 3D museum'],
  visite: ['Visite sans 3D', 'Visit without 3D'],
  jury: ['Pour le jury', 'For the jury'],
  sobriete: ['Sobriété', 'Sobriety'],
  credits: ['Crédits', 'Credits'],
  legal: ['Mentions légales', 'Legal notice'],
  privacy: ['Confidentialité', 'Privacy'],
  ecouter: ['Écouter l’audiodescription', 'Listen to the audio description (in French)'],
  mettrePause: ['Mettre en pause', 'Pause'],
  succesBulle: ['Succès : {titre}, +{jetons} {unite}.', 'Achievement: {titre}, +{jetons} {unite}.'],
  allerSalles: ['Aller aux salles', 'Skip to the rooms'],
  souvenirsReveilles: ['/ {total} souvenirs réveillés', '/ {total} memories awakened'],
  nuitsRetrouvees: ['/ 20 Nuits retrouvées', '/ 20 Nights found'],
  toutEclairer: ['Tout éclairer', 'Light everything'],
  chapeauVisite: ['Le même musée, en texte. Ta lampe suit le pointeur, le doigt ou la touche Tab : une œuvre qui reste une seconde et demie dans la lumière se réveille.', 'The same museum, in text. Your torch follows the pointer, your finger or the Tab key: a work that stays in the light for a second and a half wakes up.'],
  en2046: ['Nous sommes en 2046. Les {total} souvenirs du musée sont des réussites de 2026 à 2046 ; {racines} d’entre eux gardent leurs racines, une réussite bien réelle d’aujourd’hui, datée et sourcée, que tu peux vérifier.', 'It is 2046. The museum’s {total} memories are achievements from 2026 to 2046; {racines} of them keep their roots, a very real achievement of today, dated and sourced, that you can check.'],
  indiceLucioles: ['Vingt lucioles se cachent dans le noir, une par Nuit de l’Info depuis 2007. La lampe les révèle, la touche Tab aussi. Chacune ouvre la carte de son année. Quatre curiosités dorment aussi dans les salles : une cuvette, une mule, un serpent et un troll.', 'Twenty fireflies hide in the dark, one for each Nuit de l’Info since 2007. The torch reveals them, and so does the Tab key. Each one opens the card of its year. Four curiosities also sleep in the rooms: a toilet bowl, a mule, a snake and a troll.'],
  noteLangue: ['Les cartels du musée sont écrits en français.', 'The museum’s labels are written in French. Start with « Lecture facile », the easy-read version under each label.'],
  visitesTitre: ['Suivre une visite guidée', 'Follow a guided tour'],
  visitesChapeau: ['Le gardien t’emmène d’œuvre en œuvre. Choisis un parcours ; ses boutons, ou les flèches gauche et droite, font avancer.', 'The night guard takes you from work to work. Pick a tour; its buttons, or the left and right arrow keys, move you on.'],
  suivreVisite: ['Suivre cette visite', 'Follow this tour'],
  guidePrecedente: ['Précédente', 'Previous'],
  guideSuivante: ['Suivante', 'Next'],
  guideTerminer: ['Terminer', 'Finish'],
  guideQuitter: ['Quitter', 'Leave'],
  guideEtape: ['{titre} · {n} sur {total}', '{titre} · {n} of {total}'],
  carnet: ['Carnet', 'Notebook'],
  lectureFacile: ['Lecture facile', 'Easy read (in French)'],
  histoireVraie: ['L’histoire vraie', 'The true story (in French)'],
  sesRacines: ['Ses racines', 'Its roots'],
  // La machine à souvenirs.
  allerManette: ['Aller à la manette', 'Skip to the lever'],
  machineTitre: ['La machine à souvenirs', 'The memory machine'],
  machineChapeau: ['Trois rouleaux : une époque, un domaine, un inventeur ou un collectif. Mise un jeton, la machine s’arrête sur une réussite du musée et t’y emmène.', 'Three reels: an era, a field, an inventor or a team. Bet a token, and the machine stops on one of the museum’s achievements and takes you there.'],
  machineBanque: ['Ici, la banque gagne toujours : à chaque tirage, elle te fait découvrir quelque chose. Les jetons se gagnent en réveillant des souvenirs et en retrouvant des lucioles, un par trouvaille. Aucun argent, jamais.', 'Here, the house always wins: every draw shows you something new. Tokens are earned by waking memories and finding fireflies, one per find. No money, ever.'],
  noteMachine: ['Les souvenirs et le commentaire du guide sont en français.', 'The memories and the guide’s comments are in French.'],
  plaque: ['Machine à souvenirs, modèle 2046', 'Memory machine, model 2046'],
  rouleauEpoque: ['Époque', 'Era'],
  rouleauDomaine: ['Domaine', 'Field'],
  rouleauPorteur: ['Inventeur ou collectif', 'Inventor or team'],
  tirer: ['Tirer, 1 jeton', 'Pull, 1 token'],
  manqueJeton: ['Il te manque un jeton', 'You need a token'],
  sonCoupe: ['Son : coupé', 'Sound: off'],
  sonAllume: ['Son : allumé', 'Sound: on'],
  jeton: ['jeton', 'token'],
  jetons: ['jetons', 'tokens'],
  allerOeuvre: ['Aller voir l’œuvre', 'Go and see the work'],
  dansMusee3d: ['Dans le musée en 3D', 'In the 3D museum'],
  gainsTitre: ['Table des gains', 'Paytable'],
  gainsTexte: ['Les chances sont affichées, calculées sur les 40 œuvres du musée. Une machine honnête, ça existe.', 'The odds are shown, computed on the museum’s 40 works. An honest machine does exist.'],
  gainsRarete: ['Rareté', 'Rarity'],
  gainsChance: ['Chance par tirage', 'Odds per draw'],
  gainsGagnes: ['Tu gagnes', 'You win'],
  gainsCommune: ['Commune', 'Common'],
  gainsLegendaire: ['Légendaire, jackpot', 'Legendary, jackpot'],
  gainsSouvenir: ['Le souvenir', 'The memory'],
  gainsUnJeton: ['Le souvenir et 1 jeton', 'The memory and 1 token'],
  gainsTroisJetons: ['Le souvenir et 3 jetons', 'The memory and 3 tokens'],
  albumTitre: ['Ton album', 'Your album'],
  albumTexte: ['Chaque tirage range son souvenir ici. Tout le musée tient en 40 cartes.', 'Each draw files its memory here. The whole museum fits in 40 cards.'],
  releveTitre: ['Ton relevé de jetons', 'Your token statement'],
  releveTexte: ['Les derniers mouvements de ta caisse, comme sur un ticket de casino. Tout reste dans ton navigateur.', 'The latest moves of your purse, like a casino ticket. Everything stays in your browser.'],
  releveVide: ['Aucun mouvement pour l’instant : la maison t’a offert 3 jetons.', 'No moves yet: the house gave you 3 tokens.'],
};

export const DICT_PAGES = { fr: {}, en: {} };
for (const [cle, [francais, anglais]] of Object.entries(TEXTES_PAGES)) {
  DICT_PAGES.fr[cle] = francais;
  DICT_PAGES.en[cle] = anglais;
}

export const langueDe = (doc = globalThis.document) => (doc?.documentElement?.lang === 'en' ? 'en' : 'fr');

// Un texte de la langue courante, avec ses valeurs : texte('guideEtape', 'en', { n: 2 }).
export function texte(cle, lang = 'fr', valeurs = {}) {
  const modele = (DICT_PAGES[lang] ?? DICT_PAGES.fr)[cle] ?? DICT_PAGES.fr[cle] ?? '';
  return modele.replace(/\{(\w+)\}/g, (_, k) => String(valeurs[k] ?? ''));
}

export function traduire(doc, lang) {
  doc.documentElement.lang = lang;
  for (const el of doc.querySelectorAll('[data-i18n]')) {
    if (DICT_PAGES.fr[el.dataset.i18n] === undefined) continue;
    el.textContent = texte(el.dataset.i18n, lang, el.dataset);
  }
  for (const el of doc.querySelectorAll('[data-lang-seule]')) el.hidden = el.dataset.langSeule !== lang;
  const bouton = doc.getElementById('langue');
  if (bouton) {
    bouton.textContent = texte('switch', lang);
    bouton.lang = lang === 'fr' ? 'en' : 'fr';
  }
}

export function brancherLangue(doc = globalThis.document, { stockage = globalThis.localStorage } = {}) {
  let lang;
  try {
    lang = stockage?.getItem(CLE_LANGUE) === 'en' ? 'en' : 'fr';
  } catch {
    lang = 'fr';
  }
  doc.getElementById('langue')?.addEventListener('click', () => {
    lang = lang === 'fr' ? 'en' : 'fr';
    try {
      stockage?.setItem(CLE_LANGUE, lang); // préférence technique : exemptée de consentement
    } catch {
      // Stockage bloqué : la langue tient le temps de la page.
    }
    traduire(doc, lang);
    doc.dispatchEvent(new CustomEvent('langue-changee', { detail: { lang } }));
  });
  if (lang !== 'fr') traduire(doc, lang);
  return { get lang() { return lang; } };
}
