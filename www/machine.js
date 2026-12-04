// La machine à souvenirs. Une machine à sous détournée : on mise un jeton gagné en
// réveillant un souvenir, trois rouleaux (époque, domaine, inventeur ou collectif)
// s'arrêtent sur une vraie œuvre du musée, et le guide la commente. La banque gagne
// toujours : chaque tirage fait découvrir quelque chose.
import { creerCaisse } from './jetons.js';
import { mouvementReduit } from './lampe.js';
import { monterCarnet } from './carnet.js';
import { creerCarnet } from './succes.js';
import { brancherLangue, langueDe, texte } from './langue.js';

// Poids de tirage par rareté, et ce que rapporte chaque rareté (en plus du souvenir).
export const POIDS = { commune: 6, rare: 3, 'légendaire': 1 };
export const GAINS = { commune: 0, rare: 1, 'légendaire': 3 };
export const DOUBLON = 1;
// Garantie : au plus tard au 12e tirage, la machine sort une légendaire.
export const GARANTIE = 12;
export const EPOQUES = [[2026, 2030], [2031, 2035], [2036, 2040], [2041, 2046]];
export const NOMS_RARETE = { commune: 'Commune', rare: 'Rare', 'légendaire': 'Légendaire' };

// Hasard du navigateur, sans Math.random : un nombre dans [0, 1[.
export const alea = (source = globalThis.crypto) => source.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

export function epoque(annee) {
  const [debut, fin] = EPOQUES.find(([a, b]) => annee >= a && annee <= b) ?? [annee, annee];
  return `${debut} → ${fin}`;
}

// « Katalin Karikó et Drew Weissman, puis les équipes… » → « Katalin Karikó et Drew Weissman »
export function porteur(qui, max = 56) {
  const court = String(qui ?? '').split(',')[0].trim();
  if (court.length <= max) return court;
  // On coupe à la dernière espace ; un mot plus long que la fenêtre est coupé net.
  const coupe = court.lastIndexOf(' ', max);
  return `${court.slice(0, coupe > 0 ? coupe : max)}…`;
}

export function probabilites(oeuvres) {
  const total = oeuvres.reduce((s, o) => s + POIDS[o.rarete], 0);
  const p = { commune: 0, rare: 0, 'légendaire': 0 };
  for (const o of oeuvres) p[o.rarete] += POIDS[o.rarete] / total;
  return p;
}

export function tirer(oeuvres, x = alea(), { garantie = false } = {}) {
  // La garantie puise dans les légendaires ; s'il n'y en a aucune, elle tire dans tout le musée.
  const legendaires = oeuvres.filter((o) => o.rarete === 'légendaire');
  const urne = garantie && legendaires.length ? legendaires : oeuvres;
  const total = urne.reduce((s, o) => s + POIDS[o.rarete], 0);
  let reste = x * total;
  for (const o of urne) {
    reste -= POIDS[o.rarete];
    if (reste < 0) return o;
  }
  return urne.at(-1);
}

export function rouleaux(oeuvre, salles) {
  const salle = salles.find((s) => s.id === oeuvre.salle);
  return [
    { nom: 'Époque', valeur: epoque(oeuvre.annee) },
    { nom: 'Domaine', valeur: salle?.nom ?? oeuvre.salle },
    { nom: 'Inventeur ou collectif', valeur: porteur(oeuvre.qui) },
  ];
}

// La bande d'un rouleau : des valeurs au hasard, puis la valeur tirée en dernier.
export function bande(valeurs, finale, longueur = 12, hasard = alea) {
  const autres = valeurs.filter((v) => v !== finale);
  const b = Array.from({ length: longueur - 1 }, () => autres[Math.floor(hasard() * autres.length)] ?? finale);
  return [...b, finale];
}

export function gain(oeuvre, nouveau) {
  return GAINS[oeuvre.rarete] + (nouveau ? 0 : DOUBLON);
}

// Les règles du jeu pour un tirage, sans toucher à la caisse : légendaire ? nouveau dans
// l'album ? combien de jetons rendus ? La caisse n'est modifiée qu'une fois les rouleaux arrêtés.
export function reglerTirage(oeuvre, album = []) {
  const legendaire = oeuvre.rarete === 'légendaire';
  const nouveau = !album.includes(oeuvre.id);
  return { legendaire, nouveau, gagne: gain(oeuvre, nouveau) };
}

// L'image à montrer : celle de l'œuvre, ou à défaut la photo de sa racine réelle.
export const imageDe = (o) => (o?.visuel ? o : (o?.racine?.visuel ? o.racine : null));

// « Ses racines : Les vaccins à ARN messager, 2020. » ; rien si l'œuvre est inventée de toutes pièces.
export const texteRacine = (o) => (o?.racine ? `Ses racines : ${o.racine.titre}, ${o.racine.annee}.` : '');

// Le relevé de jetons : « +1 · Un souvenir réveillé », « −2 · blackjack ». Les motifs connus
// sont dits en clair ; ceux du casino s'affichent tels quels.
export const RELEVE_MAX = 10;
const MOTIFS = {
  'réveil': 'Un souvenir réveillé',
  luciole: 'Une luciole retrouvée',
  tirage: 'Un tirage de la machine',
  'gain de la machine': 'Un gain de la machine',
  'jeton rendu': 'Un jeton rendu par la machine',
  gain: 'Un gain',
  mise: 'Une mise',
};
export const ligneReleve = ({ n, motif }) => `${n > 0 ? '+' : '−'}${Math.abs(n)} · ${MOTIFS[motif] ?? motif}`;

export function questionGuide(oeuvre, reveillees = []) {
  const deja = reveillees.slice(-4).map((o) => `« ${o.titre} »`).join(', ');
  // Au premier tirage, rien n'est encore réveillé : on ne demande pas de lien avec ce qui a été vu.
  const demande = deja
    ? `J'ai déjà réveillé ${deja}. En deux ou trois phrases : pourquoi ce souvenir compte, quel lien avec ce que j’ai déjà vu, et quelle œuvre du musée aller voir ensuite ?`
    : 'C’est mon premier tirage. En deux ou trois phrases : pourquoi ce souvenir compte, et quelle œuvre du musée aller voir ensuite ?';
  const racine = oeuvre.racine ? ` Il est né de « ${oeuvre.racine.titre} » (${oeuvre.racine.annee}).` : '';
  const q = `Machine à souvenirs : je viens de tirer « ${oeuvre.titre} » (${oeuvre.annee}).${racine} ${demande} `
    + 'Sans adresse web : la source est déjà sur l’œuvre. Ne parle pas de sa rareté : la machine l’affiche déjà.';
  return q.slice(0, 500);
}

// Le commentaire se lit comme une phrase : une adresse web brute (« Source : https://… »)
// n'y a pas sa place, la source est déjà sur l'œuvre.
export function sansAdresses(texte) {
  return String(texte ?? '')
    .replace(/\(?\s*(?:sources?\s*:\s*)?https?:\/\/\S+\s*\)?/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .trim();
}

// Le commentaire écrit à l'avance, si le guide ne répond pas.
export function commentaireDeRepli(oeuvre, oeuvres) {
  const voisine = oeuvres.find((o) => o.salle === oeuvre.salle && o.id !== oeuvre.id);
  const rarete = { commune: 'Un souvenir commun, mais aucun n’est banal.', rare: 'Un souvenir rare : la machine te rend un jeton.', 'légendaire': 'Jackpot : un souvenir légendaire, trois jetons pour toi.' }[oeuvre.rarete];
  const premiere = String(oeuvre.texte ?? '').split(/(?<=[.!?])\s/)[0];
  return `${rarete} ${premiere}${voisine ? ` Dans la même salle, va voir « ${voisine.titre} ».` : ''}`;
}

// ---------- Le son : coupé par défaut, synthétisé, jamais indispensable ----------
export function creerSon(Contexte = globalThis.AudioContext) {
  let ctx = null;
  let actif = false;
  const note = (freq, debut, duree = 0.5, volume = 0.12) => {
    const osc = new OscillatorNode(ctx, { type: 'triangle', frequency: freq });
    const env = new GainNode(ctx, { gain: 0 });
    const t = ctx.currentTime + debut;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(volume, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duree);
    osc.connect(env).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + duree);
  };
  return {
    get actif() { return actif; },
    basculer() {
      actif = !actif;
      if (actif && !ctx && Contexte) ctx = new Contexte();
      return actif;
    },
    arret(i) { if (actif && ctx) note(660 + i * 110, 0, 0.08, 0.08); },
    jackpot() { if (actif && ctx) [1046.5, 1318.5, 1568].forEach((f, i) => note(f, i * 0.18, 1.2)); },
  };
}

// ---------- L'interface ----------
// Les rouleaux s'arrêtent de gauche à droite : le premier après 1,1 s, chaque suivant 0,45 s
// plus tard (les durées CSS de chaque bande suivent les mêmes valeurs).
export const DUREE_PREMIER_ROULEAU = 1100;
export const ECART_ROULEAUX = 450;
export const CASES_PAR_BANDE = 12;

const pourcent = (p) => `${(p * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;
const attendreDefaut = (ms) => new Promise((r) => setTimeout(r, ms));

function element(doc, balise, classe, texte) {
  const el = doc.createElement(balise);
  if (classe) el.className = classe;
  if (texte !== undefined) el.textContent = texte;
  return el;
}

export function demarrer(doc = document, options = {}) {
  const {
    charger = () => fetch('/api/musee').then((r) => r.json()),
    demanderGuide = (question) => fetch('/api/assistant', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question }) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))),
    caisse = creerCaisse(),
    hasard = alea,
    reduit = mouvementReduit(),
    attendre = attendreDefaut,
    son = creerSon(),
  } = options;
  // Le carnet de visite : jackpot et album complet sont des succès.
  const carnet = options.carnet ?? creerCarnet(undefined, { caisse, cible: doc });
  monterCarnet(doc, carnet);

  const $ = (id) => doc.getElementById(id);
  const machine = $('machine');
  const bouton = $('tirer');
  const annonce = $('annonce-machine');
  let musee = { oeuvres: [], salles: [] };
  let enCours = false;
  let numero = 0;

  function afficherJetons() {
    $('jetons-nombre').textContent = String(caisse.jetons);
    const lang = langueDe(doc);
    $('jetons-pluriel').textContent = texte(caisse.jetons > 1 ? 'jetons' : 'jeton', lang);
    const pile = $('jetons-pile');
    pile.replaceChildren(...Array.from({ length: Math.min(caisse.jetons, 12) }, () => element(doc, 'span', 'jeton')));
    bouton.textContent = texte(caisse.jetons > 0 ? 'tirer' : 'manqueJeton', lang);
    afficherReleve();
  }

  function afficherReleve() {
    const liste = $('releve-liste');
    if (!liste) return;
    const mouvements = caisse.historique.slice(-RELEVE_MAX).reverse();
    $('releve-vide').hidden = mouvements.length > 0;
    liste.replaceChildren(...mouvements.map((m) => {
      const li = element(doc, 'li', 'releve-ligne', ligneReleve(m));
      li.dataset.sens = m.n > 0 ? 'gain' : 'mise';
      return li;
    }));
  }

  function afficherAlbum() {
    const album = caisse.album.map((id) => musee.oeuvres.find((o) => o.id === id)).filter(Boolean);
    $('album-nombre').textContent = `${album.length} / ${musee.oeuvres.length}`;
    $('album-liste').replaceChildren(...album.map((o) => {
      const li = element(doc, 'li', 'album-carte');
      li.dataset.rarete = o.rarete;
      const a = element(doc, 'a', null, o.titre);
      a.href = `/visite#oeuvre-${o.id}`;
      li.append(element(doc, 'span', 'album-rarete', NOMS_RARETE[o.rarete]), a);
      return li;
    }));
  }

  function afficherTable() {
    const p = probabilites(musee.oeuvres);
    for (const r of Object.keys(POIDS)) $(`chance-${r === 'légendaire' ? 'legendaire' : r}`).textContent = pourcent(p[r]);
  }

  async function faireTourner(valeursFinales) {
    const fenetres = [...machine.querySelectorAll('.rouleau-fenetre')];
    const toutes = [
      EPOQUES.map(([a, b]) => `${a} → ${b}`),
      musee.salles.filter((s) => s.type === 'theme').map((s) => s.nom),
      musee.oeuvres.map((o) => porteur(o.qui)),
    ];
    fenetres.forEach((f, i) => {
      const b = element(doc, 'div', 'rouleau-bande');
      b.setAttribute('aria-hidden', 'true');
      const items = reduit ? [valeursFinales[i]] : bande(toutes[i], valeursFinales[i], CASES_PAR_BANDE, hasard);
      b.append(...items.map((v) => element(doc, 'span', 'rouleau-case', v)));
      b.style.setProperty('--cases', String(items.length - 1));
      b.style.setProperty('--duree', `${DUREE_PREMIER_ROULEAU + i * ECART_ROULEAUX}ms`);
      f.replaceChildren(b);
    });
    if (!reduit) {
      // Lire une dimension force le navigateur à poser les bandes en haut avant de passer
      // à l'état « tourne » : sans cela, la transition CSS ne repartirait pas à chaque tirage.
      void machine.offsetWidth;
      machine.dataset.etat = 'tourne';
    }
    for (let i = 0; i < fenetres.length; i += 1) {
      if (!reduit) await attendre(i === 0 ? DUREE_PREMIER_ROULEAU : ECART_ROULEAUX);
      fenetres[i].replaceChildren(element(doc, 'span', 'rouleau-case rouleau-final', valeursFinales[i]));
      son.arret(i);
    }
  }

  function afficherResultat(oeuvre, nouveau, gagne) {
    const r = $('resultat');
    r.hidden = false;
    r.dataset.rarete = oeuvre.rarete;
    $('resultat-rarete').textContent = oeuvre.rarete === 'légendaire' ? 'Jackpot, légendaire' : NOMS_RARETE[oeuvre.rarete];
    $('resultat-titre').textContent = oeuvre.titre;
    const visuel = $('resultat-visuel');
    const image = imageDe(oeuvre);
    visuel.hidden = !image;
    if (image) {
      const img = visuel.querySelector('img');
      img.src = `${image.visuel}-800.webp`;
      img.alt = image.alt ?? '';
    }
    $('resultat-racine').textContent = texteRacine(oeuvre);
    $('resultat-qui').textContent = oeuvre.qui;
    $('resultat-reveil').textContent = oeuvre.resume;
    const gains = [nouveau ? 'Nouveau dans ton album.' : 'Déjà dans ton album : la machine te rend un jeton.'];
    if (GAINS[oeuvre.rarete]) gains.push(`+${GAINS[oeuvre.rarete]} jeton${GAINS[oeuvre.rarete] > 1 ? 's' : ''} pour la rareté.`);
    $('resultat-gain').textContent = gagne ? gains.join(' ') : gains[0];
    $('aller-visite').href = `/visite#oeuvre-${oeuvre.id}`;
    $('aller-musee').href = `/musee/#oeuvre-${oeuvre.id}`;
  }

  // `n` est le numéro du tirage commenté : si le visiteur a relancé la machine pendant que le
  // guide réfléchissait, la réponse tardive est jetée au lieu d'écraser le tirage suivant.
  async function commenter(oeuvre, n) {
    const zone = $('commentaire');
    const source = $('commentaire-source');
    zone.textContent = 'Le gardien réfléchit…';
    source.textContent = '';
    const reveillees = caisse.reveilles.map((id) => musee.oeuvres.find((o) => o.id === id)).filter(Boolean);
    let texte;
    let origine;
    try {
      const r = await demanderGuide(questionGuide(oeuvre, reveillees));
      if (!r?.reponse) throw new Error('vide');
      texte = sansAdresses(r.reponse);
      origine = 'Commentaire du guide, une IA qui consulte le musée à chaque tirage.';
    } catch {
      texte = commentaireDeRepli(oeuvre, musee.oeuvres);
      origine = 'Le guide dort : commentaire écrit à l’avance par l’équipe du musée.';
    }
    if (n !== numero) return;
    zone.textContent = texte;
    source.textContent = origine;
  }

  async function lancer() {
    if (enCours || !musee.oeuvres.length) return null;
    if (!caisse.depenser()) {
      annonce.textContent = 'Il te manque un jeton. Réveille un souvenir dans la visite : un jeton par souvenir.';
      $('sans-jeton').hidden = false;
      return null;
    }
    delete machine.dataset.jackpot;
    $('sans-jeton').hidden = true;
    // Pendant le tirage, un second clic est ignoré ; le bouton ne change pas d'aspect.
    enCours = true;
    numero += 1;
    const n = numero;
    machine.setAttribute('aria-busy', 'true');
    annonce.textContent = 'Rien ne va plus.';
    const oeuvre = tirer(musee.oeuvres, hasard(), { garantie: caisse.sansLegendaire >= GARANTIE - 1 });
    const { legendaire, nouveau, gagne } = reglerTirage(oeuvre, caisse.album);
    const valeurs = rouleaux(oeuvre, musee.salles).map((r) => r.valeur);
    try {
      await faireTourner(valeurs);
    } catch {
      // La machine s'est coincée : le jeton est rendu, rien n'entre dans l'album.
      caisse.gagner(1, 'jeton rendu');
      afficherJetons();
      annonce.textContent = 'La machine s’est coincée : ton jeton t’est rendu. Tire encore.';
      return null;
    } finally {
      machine.dataset.etat = 'arrete';
      machine.removeAttribute('aria-busy');
      enCours = false;
    }
    caisse.collecter(oeuvre.id, legendaire);
    if (gagne) caisse.gagner(gagne, 'gain de la machine');
    if (legendaire) {
      machine.dataset.jackpot = '';
      son.jackpot();
      carnet.debloquer('jackpot');
    }
    if (caisse.album.length >= musee.oeuvres.length) carnet.debloquer('album-complet');
    afficherResultat(oeuvre, nouveau, gagne);
    afficherJetons();
    afficherAlbum();
    annonce.textContent = `${valeurs.join(', ')}. ${legendaire ? 'Jackpot ! ' : ''}${NOMS_RARETE[oeuvre.rarete]} : ${oeuvre.titre}.`;
    await commenter(oeuvre, n);
    return oeuvre;
  }

  bouton.addEventListener('click', lancer);
  // Un jeton gagné ailleurs (visite ouverte dans un autre onglet, casino) s'affiche ici aussi.
  caisse.ecouter?.(afficherJetons);
  const libellerSon = () => {
    const bouton = $('son');
    bouton.textContent = texte(bouton.getAttribute('aria-pressed') === 'true' ? 'sonAllume' : 'sonCoupe', langueDe(doc));
  };
  $('son').addEventListener('click', (e) => {
    const actif = son.basculer();
    e.currentTarget.setAttribute('aria-pressed', String(actif));
    libellerSon();
  });
  // L'interface suit la langue choisie, comme sur l'accueil ; les souvenirs restent en français.
  doc.addEventListener('langue-changee', () => {
    afficherJetons();
    libellerSon();
  });
  brancherLangue(doc);
  libellerSon();

  const pret = Promise.resolve(charger())
    .then((m) => {
      musee = { oeuvres: m.oeuvres ?? [], salles: m.salles ?? [] };
      afficherTable();
      afficherJetons();
      afficherAlbum();
      machine.dataset.etat = 'pret';
    })
    .catch(() => {
      // Sans souvenirs, la manette est désactivée et dit pourquoi : un clic sans effet serait muet.
      bouton.disabled = true;
      bouton.textContent = 'Machine en panne';
      annonce.textContent = 'La machine ne trouve pas les souvenirs. Recharge la page dans un instant.';
    });

  return { lancer, pret };
}

if (globalThis.document?.getElementById('machine')) demarrer();
