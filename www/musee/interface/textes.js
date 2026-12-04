// La langue de l'interface : celle du site (préférence « lang » du stockage, posée par l'accueil, ou <html lang>).
// Le français est la source ; l'anglais est donné phrase par phrase. Les noms des salles et des œuvres restent en
// français, comme les cartels. Un modèle cite ses valeurs entre accolades : « {n} ».

export const CLE_LANGUE = 'lang';

export function langueVisiteur(doc = globalThis.document, stockage = globalThis.localStorage) {
  if (doc?.documentElement?.lang === 'en') return 'en';
  try {
    return stockage?.getItem(CLE_LANGUE) === 'en' ? 'en' : 'fr';
  } catch {
    return 'fr';
  }
}

export const EN = {
  // le téléphone-manette
  'Transforme ton téléphone en manette': 'Turn your phone into a controller',
  'Manette connectée': 'Controller connected',
  'Ton téléphone devient la manette': 'Your phone becomes the controller',
  'Scanne le QR avec l’appareil photo du téléphone, ou tape l’adresse. Rien à installer.': 'Scan the QR code with your phone’s camera, or type the address. Nothing to install.',
  Fermer: 'Close',
  // les réglages
  Réglages: 'Settings',
  'Réglages (Échap)': 'Settings (Esc)',
  Regard: 'Looking around',
  Souris: 'Mouse',
  'Téléphone-manette': 'Phone controller',
  Doigt: 'Finger',
  'Inverser l’axe vertical': 'Invert the vertical axis',
  Son: 'Sound',
  Volume: 'Volume',
  Voix: 'Voices',
  Toutes: 'All',
  Essentielles: 'Essential only',
  Aucune: 'None',
  Lecture: 'Reading',
  'Taille du texte': 'Text size',
  Normale: 'Normal',
  Grande: 'Large',
  'Très grande': 'Extra large',
  'Contraste élevé': 'High contrast',
  'Mouvement réduit': 'Reduced motion',
  Vue: 'View',
  Caméra: 'Camera',
  'À la 1re personne': 'First person',
  'À la 3e personne': 'Third person',
  Rétablir: 'Reset',
  'Reprendre la visite': 'Back to the visit',
  'Réglages rétablis.': 'Settings reset.',
  'Enregistré : {libelle}, {valeur}.': 'Saved: {libelle}, {valeur}.',
  activé: 'on',
  désactivé: 'off',
  // le plan
  Plan: 'Map',
  'Plan du musée': 'Museum map',
  'Plan du musée (M)': 'Museum map (M)',
  'Touche une salle déjà visitée pour y retourner.': 'Tap a room you have visited to go back there.',
  'Clique une salle déjà visitée pour y retourner. M ou Échap pour fermer.': 'Click a room you have visited to go back there. M or Esc to close.',
  'Salles du musée': 'Museum rooms',
  'tu es ici': 'you are here',
  '{r} / {t} souvenirs': '{r} / {t} memories',
  visitée: 'visited',
  'pas encore visitée': 'not visited yet',
  'Lucioles retrouvées : {n} / {t}': 'Fireflies found: {n} / {t}',
  'Le hall': 'The hall',
  'La grande galerie': 'The great gallery',
  // le didacticiel
  'Allume ou éteins ta lampe': 'Turn your torch on or off',
  'Glisse à droite de l’écran pour regarder': 'Swipe on the right of the screen to look around',
  'Éclaire une œuvre : elle se réveille': 'Light up a work: it wakes up',
  'Vise une œuvre avec ta lampe : elle se réveille': 'Aim your torch at a work: it wakes up',
  'Tiens Maj pour courir': 'Hold Shift to run',
  'Tiens Courir, ou pousse le stick au bord': 'Hold Courir, or push the stick to the edge',
  'Tiens Courir, ou pousse le pouce au bord': 'Hold Courir, or push your thumb to the edge',
  'Le plan du musée': 'The museum map',
  'Le plan du musée, en haut à droite': 'The museum map, top right',
  Maj: 'Shift',
  Passer: 'Skip',
  'Passer (H)': 'Skip (H)',
  // la reprise
  'Reprendre ta visite ?': 'Resume your visit?',
  'Nouvelle visite': 'New visit',
  Reprendre: 'Resume',
  'Tu étais dans « {ou} »': 'You were in “{ou}”',
  'Ta visite t’attend': 'Your visit is waiting',
  '{debut}, avec {n} souvenir réveillé. Les lucioles retrouvées restent trouvées.': '{debut}, with {n} memory awakened. The fireflies you found stay found.',
  '{debut}, avec {n} souvenirs réveillés. Les lucioles retrouvées restent trouvées.': '{debut}, with {n} memories awakened. The fireflies you found stay found.',
  // la carte des commandes
  Commandes: 'Controls',
  Action: 'Action',
  'Clavier et souris': 'Keyboard and mouse',
  'Écran tactile': 'Touch screen',
  'Regarder autour de toi': 'Look around',
  'Stick droit': 'Right stick',
  'Glisse à droite de l’écran': 'Swipe on the right of the screen',
  Marcher: 'Walk',
  'ZQSD, WASD ou flèches': 'WASD, ZQSD or arrow keys',
  'Stick gauche': 'Left stick',
  'Pouce à gauche de l’écran': 'Thumb on the left of the screen',
  Courir: 'Run',
  'Tiens Maj': 'Hold Shift',
  Lampe: 'Lampe',
  'Toujours allumée': 'Always on',
  'Réveiller une œuvre': 'Wake up a work',
  'Éclaire-la une seconde': 'Light it for a second',
  'Vise-la une seconde': 'Aim at it for a second',
  'Agir, s’asseoir': 'Act, sit down',
  'Le bouton qui apparaît': 'The button that appears',
  'Se lever, dire non': 'Stand up, say no',
  Échap: 'Esc',
  Menu: 'Menu',
  'Le bouton Se lever': 'The Se lever (stand up) button',
  'Bouton Plan': 'Map button',
  'Photo souvenir': 'Souvenir photo',
  'Bouton Photo': 'Photo button',
  'Échap, souris libre': 'Esc, with the mouse free',
  'Bouton Réglages': 'Settings button',
  'Ces commandes': 'These controls',
  'H ou ?': 'H or ?',
  'Réglages, puis Commandes': 'Settings, then Controls',
  // la photo
  Photo: 'Photo',
  'Photo souvenir (P)': 'Souvenir photo (P)',
  'Cadre ton souvenir à la lampe.': 'Frame your memory with the torch.',
  'Cadre ton souvenir à la lampe. P : prendre la photo · Échap : sortir.': 'Frame your memory with the torch. P: take the photo · Esc: leave.',
  'Mode photo': 'Photo mode',
  'Prendre la photo': 'Take the photo',
  Sortir: 'Leave',
  'Ton souvenir': 'Your memory',
  'Une autre': 'Another one',
  'Retour au musée': 'Back to the museum',
  Télécharger: 'Download',
  'Préparation…': 'Preparing…',
  'Photo indisponible': 'Photo unavailable',
  'Photo souvenir, avec le cartouche {titre}': 'Souvenir photo, with the label {titre}',
  'Photo souvenir : {nom}, avec le cartouche {titre}': 'Souvenir photo: {nom}, with the label {titre}',
};

// une phrase dans la langue voulue, ses valeurs posées
export function tr(lang, phrase, valeurs = {}) {
  const modele = lang === 'en' ? (EN[phrase] ?? phrase) : phrase;
  return modele.replace(/\{(\w+)\}/g, (m, k) => (k in valeurs ? String(valeurs[k]) : m));
}
