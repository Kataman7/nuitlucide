import { lireVisites } from '../data/visites.js';
import voix from '../data/voix.json' with { type: 'json' };
import { resultat } from '../labo/calcul.js';

// La visite sans 3D : les mêmes salles et les mêmes œuvres que le musée en 3D,
// en HTML sémantique rendu côté serveur. Elle se lit sans script, au clavier et au
// lecteur d'écran ; le script de la page ne fait qu'ajouter la lampe.

const ECHAPPE = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ECHAPPE[c]);

// Typographie française : espaces insécables avant : ; ? ! et dans les guillemets.
export function typo(texte) {
  return esc(texte)
    .replace(/ ([:;?!])/g, ' $1')
    .replace(/« /g, '« ')
    .replace(/ »/g, ' »')
    .replace(/(\d) (°C|%|h\b)/g, '$1 $2');
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

// « 2019-04-10 » → « 10 avril 2019 » ; « 2020-12 » → « décembre 2020 ».
export function dateLongue(iso) {
  const m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(iso ?? '');
  if (!m) return '';
  const [, a, mois, jour] = m;
  if (!mois) return a;
  const nomMois = MOIS[Number(mois) - 1];
  return jour ? `${Number(jour) === 1 ? '1er' : Number(jour)} ${nomMois} ${a}` : `${nomMois} ${a}`;
}

export function dateCartel(o) {
  if (o.type === 'futur') return `Souvenir du futur, vers ${o.annee}`;
  return dateLongue(o.date) || String(o.annee);
}

function visuel(o, classe = 'oeuvre-visuel') {
  if (!o.visuel) return '';
  const v = esc(o.visuel);
  return `<figure class="${classe}"><img src="${v}-800.webp" srcset="${v}-800.webp 800w, ${v}.webp 1600w" sizes="(min-width: 60rem) 38rem, 100vw" width="800" height="600" loading="lazy" decoding="async" alt="${esc(o.alt)}"></figure>`;
}

const source = (s) => (s.source ? `Source&nbsp;: <a href="${esc(s.source)}">${typo(s.sourceNom)}</a>, consultée le ${dateLongue(s.sourceDate)}.` : '');

function mentions(o) {
  const parts = [esc(o.inventaire)];
  if (o.type === 'futur') parts.push('Souvenir du futur, rien ne prouve encore qu’il aura lieu.');
  if (o.source) parts.push(source(o));
  if (o.credit) parts.push(`Visuel&nbsp;: ${typo(o.credit)}.`);
  return parts.join(' ');
}

// La racine : la réussite réelle, sourcée, dont le souvenir du futur est né. Sa photo
// tient lieu de visuel tant que l'œuvre n'a pas le sien.
export function renderRacine(r) {
  if (!r) return '';
  const quand = dateLongue(r.date) || String(r.annee);
  const credit = r.credit ? ` Visuel&nbsp;: ${typo(r.credit)}.` : '';
  return `<div class="cartel-racine">
${visuel(r, 'oeuvre-visuel racine-visuel')}<p class="racine-titre"><span class="racine-mot" data-i18n="sesRacines">Ses racines</span> ${typo(r.titre)}, ${typo(quand)}</p>
<p class="racine-qui">${typo(r.qui)}. ${typo(r.resume)}</p>
<details class="racine-histoire"><summary data-i18n="histoireVraie">L’histoire vraie</summary><p>${typo(r.texte)}</p></details>
<p class="cartel-mentions">${source(r)}${credit}</p>
</div>`;
}

// Lecture facile (FALC) : le même souvenir en phrases courtes, à déplier sous le cartel.
export const AVERTISSEMENT_FALC = 'C’est un souvenir du futur. Il n’est pas encore arrivé.';
export function renderFalc(o) {
  if (!o.falc) return '';
  const debut = o.type === 'futur' ? `<p>${typo(AVERTISSEMENT_FALC)}</p>\n` : '';
  return `<details class="cartel-falc"><summary data-i18n="lectureFacile">Lecture facile</summary>
${debut}<p>${typo(o.falc)}</p>
</details>
`;
}

// L'audiodescription de chaque œuvre (src/data/voix.json) : un lien vers son MP3, qui marche
// sans script ; www/ecoute.js en fait un bouton lecture et pause, chargé seulement au clic.
export const AUDIODESCRIPTIONS = new Map((voix.sons ?? [])
  .filter((s) => s.declencheur?.type === 'audiodescription' && s.url)
  .map((s) => [s.declencheur.cle, s]));

export function renderEcoute(o, pistes = AUDIODESCRIPTIONS) {
  const piste = pistes.get(o.id);
  if (!piste) return '';
  const duree = Math.round(piste.duree ?? 0);
  return `<p class="cartel-ecoute"><a class="lien-bouton" href="${esc(piste.url)}" data-audio="${esc(piste.url)}" data-i18n="ecouter">Écouter l’audiodescription</a>${duree ? ` <span class="cartel-mentions">${duree}&nbsp;s</span>` : ''}</p>
`;
}

export function renderOeuvre(o) {
  const futur = o.type === 'futur' ? ' cartel-futur' : '';
  return `<li><article id="oeuvre-${esc(o.id)}" class="cartel${futur}" data-reveil="${esc(o.id)}" data-rarete="${esc(o.rarete)}" tabindex="0" aria-labelledby="titre-${esc(o.id)}">
${visuel(o)}<h3 id="titre-${esc(o.id)}" class="cartel-titre">${typo(o.titre)}</h3>
<p class="cartel-qui">${typo(o.qui)}</p>
<p class="cartel-date">${typo(dateCartel(o))}${o.lieu ? `, ${typo(o.lieu)}` : ''}</p>
<p class="cartel-reveil">${typo(o.resume)}</p>
<p class="cartel-texte">${typo(o.texte)}</p>
${renderFalc(o)}${renderEcoute(o)}${renderRacine(o.racine)}<p class="cartel-mentions">${mentions(o)}</p>
</article></li>`;
}

const nombre = (n) => Number(n).toLocaleString('fr-FR').replace(/\s/g, ' ');
const ordinal = (n) => (n === 1 ? '1re' : `${n}e`);

// Une carte par édition de la Nuit de l'Info, depuis src/data/editions.json.
export function renderEdition(e) {
  const chiffres = e.participants
    ? `${nombre(e.participants)} participants, ${nombre(e.equipes)} équipes${e.sites ? `, ${nombre(e.sites)} sites` : ''}`
    : e.releveEnCours
      ? `En cours : ${nombre(e.releveEnCours.participants)} participants et ${nombre(e.releveEnCours.equipes)} équipes inscrits au dernier relevé`
      : 'Chiffres absents des archives';
  const sujet = e.theme ? `« ${e.theme} »` : 'Sujet à retrouver dans les archives';
  return `<li><article id="edition-${esc(e.annee)}" class="edition" data-edition="${esc(e.annee)}">
<h3 class="edition-annee">${esc(e.annee)}</h3>
<p class="edition-rang">${ordinal(e.edition)} édition</p>
<p class="edition-sujet">${typo(sujet)}</p>
<p class="edition-chiffres">${typo(chiffres)}</p>
<p class="cartel-mentions"><a href="${esc(e.source)}">Archives officielles ${esc(e.annee)}</a></p>
</article></li>`;
}

// Le chiffre que le labo de vérification rejoue (défi Data Detective) : affiché ici tel
// que le labo le calcule, avec son calcul et le lien pour le vérifier.
export function renderChiffreLabo(editions) {
  const r = resultat(editions);
  if (!r) return '<p><a class="bouton-second" href="/labo/">Vérifier les chiffres de la Nuit au labo</a></p>';
  const m = r.multiplication;
  return `<figure class="chiffre-labo">
<p class="chiffre-labo-valeur">${esc(m.texte)}</p>
<figcaption><p class="chapeau">${typo(r.phrase)}</p>
<p class="cartel-mentions">Calcul&nbsp;: ${typo(m.calcul)}. <a href="/labo/">Vérifier ce chiffre</a></p></figcaption>
</figure>`;
}

// Ce qu'on trouve dans les salles spéciales, qui n'exposent pas d'œuvres.
export const ACTIONS_SPECIALES = {
  guide: '<div id="guide" class="visite-guide"></div>',
  machine: '<p><a class="bouton-second" href="/machine">Ouvrir la machine à souvenirs</a></p>',
  labo: '<p><a class="bouton-second" href="/labo/">Entrer dans le labo</a></p>',
  baie: '<p><a class="bouton-second" href="/musee/">Voir la Terre depuis la baie, dans le musée en 3D</a></p>',
  casino: '<p><a class="bouton-second" href="/musee/">S’asseoir à une table, dans le musée en 3D</a> <a class="bouton-second" href="/machine">Ou tirer la machine à souvenirs ici</a></p>',
};

export function renderSalle(salle, oeuvres, editions = [], lucioles = '') {
  let contenu = ACTIONS_SPECIALES[salle.id] ?? '';
  if (oeuvres.length) contenu = `<ol class="visite-oeuvres">${oeuvres.map(renderOeuvre).join('\n')}</ol>`;
  if (salle.id === 'nuit-info' && editions.length) {
    contenu = `${renderChiffreLabo(editions)}<ol class="visite-editions">${editions.map(renderEdition).join('\n')}</ol>`;
  }
  return `<section id="salle-${esc(salle.id)}" class="visite-salle visite-salle-${esc(salle.type)}" aria-labelledby="titre-salle-${esc(salle.id)}">
<header class="visite-salle-entete"><h2 id="titre-salle-${esc(salle.id)}">${typo(salle.nom)}</h2>
<p class="chapeau">${typo(salle.description)}</p>${oeuvres.length ? `<p class="visite-salle-compte">${oeuvres.length} œuvre${oeuvres.length > 1 ? 's' : ''}</p>` : ''}</header>
${contenu}${lucioles}
</section>`;
}

// Les 20 lucioles, une par édition, réparties dans les salles à des places fixes
// (calculées depuis l'année : chaque visiteur cherche au même endroit).
const pgcd = (a, b) => (b ? pgcd(b, a % b) : a);
// Le pas de 4 salles, ou le premier pas premier avec leur nombre : les lucioles visitent
// toutes les salles, quel que soit leur nombre.
export const pasLucioles = (n) => [4, 3, 5, 7].find((p) => pgcd(p, n) === 1) ?? 1;

export function placerLucioles(editions, salles) {
  const parSalle = Object.fromEntries(salles.map((s) => [s.id, []]));
  const pas = pasLucioles(salles.length);
  editions.forEach((e, i) => {
    const salle = salles[(i * pas) % salles.length];
    const x = 6 + ((e.annee * 37) % 86);
    const y = 8 + ((e.annee * 53) % 80);
    parSalle[salle.id].push(`<button type="button" class="luciole" data-luciole="${esc(e.annee)}" style="--px:${x}%;--py:${y}%" aria-label="Une luciole : la Nuit de l’Info ${esc(e.annee)}"></button>`);
  });
  return Object.fromEntries(Object.entries(parSalle).map(([id, l]) => [id, l.join('')]));
}

// Les curiosités : des clins d'œil aux sujets passés, cachés dans les salles. Chacune est
// un <details> natif, utilisable au clavier et au lecteur d'écran sans script.
export const CURIOSITES = [
  {
    id: 'cuvette-2020',
    salle: 'climat',
    x: 82,
    y: 14,
    titre: 'Une cuvette de toilette, rapportée par la mer',
    texte: 'En 2020, le sujet de la Nuit de l’Info, porté par Surfrider, parlait des déchets qui envahissent les océans. Son auteur y précisait avoir « littéralement failli se faire assommer par une cuvette de toilette » en surfant. Le musée l’expose, à bonne distance.',
    source: 'Sujet de la Nuit de l’Info 2020',
  },
  {
    id: 'qrx16-2018',
    salle: 'entraide',
    x: 88,
    y: 30,
    titre: 'QrX16, la mule robot',
    texte: 'En 2018, le sujet suivait un explorateur seul dans le désert du Namib, avec un sac de presque 70 kilos. Pour le porter, il appelait QrX16, « un robot 4x4 tropicalisé », qui le suivait pas à pas. Elle attend ici sa prochaine traversée.',
    source: 'Sujet de la Nuit de l’Info 2018',
  },
  {
    id: 'ch2019-2018',
    salle: 'savoir',
    x: 90,
    y: 62,
    titre: 'CH2019 et le serpent',
    texte: 'Dans le même sujet de 2018, CH2019, un petit robot à capteurs qui tournait autour du camp, signalait un serpent. Le robot veille toujours. Le serpent aussi, quelque part sous cette vitrine : il dort.',
    source: 'Sujet de la Nuit de l’Info 2018',
  },
  {
    id: 'troll-discord',
    salle: 'nuit-info',
    x: 3,
    y: 4,
    titre: 'Le troll de Discord, espèce menacée',
    texte: 'La vidéo de lancement de 2026 compte parmi les missions du bureau national la gestion « des trolls et des informaticiens qui ne connaissent plus leur adresse mail sur Discord ». Ce spécimen, l’un des derniers, a été recueilli par le musée. Prière de ne pas le nourrir.',
    source: 'Vidéo de lancement de la Nuit de l’Info 2026',
  },
];

export function renderCuriosite(c) {
  // Près du bord droit, le cartel s'ouvre vers la gauche pour rester dans l'écran.
  const cote = c.x > 60 ? ' curiosite-droite' : '';
  return `<details class="curiosite${cote}" data-curiosite="${esc(c.id)}" style="--px:${c.x}%;--py:${c.y}%">
<summary aria-label="Une curiosité : ${esc(c.titre)}"></summary>
<div class="curiosite-cartel"><h3 class="curiosite-titre">${typo(c.titre)}</h3><p>${typo(c.texte)}</p><p class="cartel-mentions">Source&nbsp;: ${typo(c.source)}.</p></div>
</details>`;
}

export const FINAL = `<section id="final" class="final" aria-labelledby="titre-final" hidden>
<p class="final-heure" aria-hidden="true">16:39</p>
<h2 id="titre-final" tabindex="-1">Les vingt Nuits sont retrouvées</h2>
<p class="chapeau">Il est 16&nbsp;h&nbsp;39, tout le musée s’allume. Merci à Pierre-Alain Muller, Sébastien Mosser et Mireille Blay-Fornarino, qui ont lancé la Nuit de l’Info, et à toutes celles et ceux qui l’ont tenue éveillée depuis 2007.</p>
<p>Vingt ans de Nuitudiants qui ont codé jusqu’au lever du soleil. Celle-ci est la vingtième.</p>
<p class="final-retour">L’horloge a sauté vingt ans en arrière. Nous sommes le 3 décembre 2026, quelques minutes avant la 20<sup>e</sup> édition. Tu sais maintenant ce que 2046 garde en mémoire&nbsp;: il ne reste plus qu’à le construire.</p>
</section>`;

// Les visites guidées : sans script, chaque parcours se déplie et se lit comme un guide écrit
// (la phrase du gardien, puis le lien vers l'œuvre) ; le script ajoute « Suivre cette visite ».
export function renderVisitesGuidees(visites, musee) {
  if (!visites?.length) return '';
  const parcours = visites.map((v) => {
    const etapes = v.etapes.map((e) => {
      // Une étape mène à une œuvre, ou à une salle entière (la baie, la salle des 20 ans).
      const salle = e.salle ? musee.salle(e.salle) : null;
      const ancre = e.salle ? `salle-${e.salle}` : `oeuvre-${e.oeuvre}`;
      const nom = e.salle ? (salle?.nom ?? e.salle) : (musee.oeuvre(e.oeuvre)?.titre ?? e.oeuvre);
      return `<li data-etape="${esc(ancre)}"><p class="visite-transition">${typo(e.transition)}</p><a href="#${esc(ancre)}">${typo(nom)}</a></li>`;
    }).join('');
    return `<li><details class="visite-guidee" data-visite="${esc(v.id)}">
<summary><span class="visite-guidee-titre">${typo(v.titre)}</span> · ${v.etapes.length} étapes</summary>
<p>${typo(v.chapeau)}</p>
<button type="button" class="bouton" data-suivre="${esc(v.id)}" data-i18n="suivreVisite" hidden>Suivre cette visite</button>
<ol class="visite-etapes">${etapes}</ol>
</details></li>`;
  }).join('\n');
  return `<section class="visites-guidees" aria-labelledby="titre-visites">
<h2 id="titre-visites" data-i18n="visitesTitre">Suivre une visite guidée</h2>
<p data-i18n="visitesChapeau">Le gardien t’emmène d’œuvre en œuvre. Choisis un parcours&nbsp;; ses boutons, ou les flèches gauche et droite, font avancer.</p>
<ul class="visites-liste">
${parcours}
</ul>
</section>`;
}

export const BANDEAU_VISITE = `<div id="guide-visite" class="guide-visite" role="region" aria-labelledby="guide-visite-titre" hidden>
<p id="guide-visite-titre" class="guide-visite-titre"></p>
<p id="guide-visite-transition" class="guide-visite-transition" aria-live="polite"></p>
<div class="guide-visite-commandes">
<button id="guide-precedente" class="bouton-second" type="button" data-i18n="guidePrecedente">Précédente</button>
<button id="guide-suivante" class="bouton" type="button" data-i18n="guideSuivante">Suivante</button>
<button id="guide-quitter" class="bouton-second" type="button" data-i18n="guideQuitter">Quitter</button>
</div>
</div>`;

export function renderVisite(musee, editions = [], visites = lireVisites()) {
  // Le hall et les couloirs n'existent qu'en 3D : la visite sans 3D va de salle en salle.
  const salles = musee.salles.filter((s) => s.id !== 'hall' && s.type !== 'couloir');
  const plan = salles.map((s) => `<li><a href="#salle-${esc(s.id)}">${typo(s.nom)}</a></li>`).join('');
  const total = musee.oeuvres.length;
  const racines = musee.oeuvres.filter((o) => o.racine).length;
  const lucioles = placerLucioles(editions, salles);
  const caches = (id) => (lucioles[id] ?? '') + CURIOSITES.filter((c) => c.salle === id).map(renderCuriosite).join('');
  const corps = salles.map((s) => renderSalle(s, musee.oeuvresDe(s.id), editions, caches(s.id))).join('\n');
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Visite sans 3D · Nuit Lucide</title>
<meta name="description" content="Toutes les salles et les ${total} œuvres du musée Nuit Lucide, en texte : les réussites de l’Humanité de 2026 à 2046, et les réussites d’aujourd’hui, sourcées, dont elles sont nées.">
<meta name="theme-color" content="#0b0f18">
<link rel="stylesheet" href="/styles.css">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
</head>
<body class="page-visite">
<a class="skip" href="#visite" data-i18n="allerSalles">Aller aux salles</a>
<header class="visite-entete">
<a class="marque" href="/">Nuit Lucide</a>
<p class="compteur visite-compteur" aria-live="polite"><span id="compteur-nombre" class="compteur-nombre">0</span><span class="compteur-libelle" data-i18n="souvenirsReveilles" data-total="${total}">/ ${total} souvenirs réveillés</span></p>
<p class="compteur visite-nuits"><span id="nuits-nombre" class="compteur-nombre nuits-nombre">0</span><span class="compteur-libelle" data-i18n="nuitsRetrouvees">/ 20 Nuits retrouvées</span></p>
<button id="tout-eclairer" class="bouton-second" type="button" data-i18n="toutEclairer">Tout éclairer</button>
<details id="carnet" class="carnet" hidden><summary><span data-i18n="carnet">Carnet</span> <span id="carnet-nombre" class="carnet-nombre">0</span>&nbsp;/ <span id="carnet-total"></span></summary><ol id="carnet-liste" class="carnet-liste" tabindex="0" aria-label="Les succès du carnet"></ol></details>
</header>
<p id="carnet-bulle" class="carnet-bulle" aria-hidden="true" hidden></p>
<main id="visite" class="zone-lampe visite" tabindex="-1">
<div class="visite-intro">
<h1 data-i18n="visite">Visite sans 3D</h1>
<p class="chapeau" data-i18n="chapeauVisite">Le même musée, en texte. Ta lampe suit le pointeur, le doigt ou la touche Tab&nbsp;: une œuvre qui reste une seconde et demie dans la lumière se réveille.</p>
<p data-i18n="en2046" data-total="${total}" data-racines="${racines}">Nous sommes en 2046. Les ${total} souvenirs du musée sont des réussites de 2026 à 2046&nbsp;; ${racines} d’entre eux gardent leurs racines, une réussite bien réelle d’aujourd’hui, datée et sourcée, que tu peux vérifier.</p>
<p class="visite-indice" data-i18n="indiceLucioles">Vingt lucioles se cachent dans le noir, une par Nuit de l’Info depuis 2007. La lampe les révèle, la touche Tab aussi. Chacune ouvre la carte de son année. Quatre curiosités dorment aussi dans les salles&nbsp;: une cuvette, une mule, un serpent et un troll.</p>
<p class="visite-note-langue" data-i18n="noteLangue" data-lang-seule="en" hidden>Les cartels du musée sont écrits en français.</p>
<nav class="visite-plan" aria-label="Plan du musée"><ol>${plan}</ol></nav>
${renderVisitesGuidees(visites, musee)}
</div>
${FINAL}
${corps}
</main>
<footer class="visite-pied">
<a href="/" data-i18n="accueil">Accueil</a> · <a href="/musee/" data-i18n="musee3d">Le musée en 3D</a> · <a href="/jury" data-i18n="jury">Pour le jury</a> · <a href="/sobriete" data-i18n="sobriete">Sobriété</a> · <a href="/credits" data-i18n="credits">Crédits</a> · <a href="/mentions-legales" data-i18n="legal">Mentions légales</a> · <a href="/confidentialite" data-i18n="privacy">Confidentialité</a> · <button id="langue" class="lien-bouton" type="button" lang="en">English</button>
</footer>
${BANDEAU_VISITE}
<p id="annonce" class="visuellement-cache" aria-live="polite"></p>
<script type="module" src="/visite.js"></script>
</body>
</html>`;
}
