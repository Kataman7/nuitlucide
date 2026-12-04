// L'interface du jeu : ce qui rend la visite agréable à prendre en main, en un module branché par l'API des modules
// du moteur (jeu.brancher). Le coin en haut à droite (téléphone-manette, plan, réglages), le plan (M), le panneau
// Réglages (Échap), le didacticiel de la première visite, et la lecture (taille du texte, contraste, mouvement réduit). Rien d'affiché qui ne serve ; aucun travail par image
// tant que rien n'est ouvert.
import { monterCarte } from './carte.js';
import { creerDidacticiel } from './didacticiel.js';
import { monterBoutonManette } from './manette.js';
import { monterReglages } from './panneau.js';
import { creerReglages } from './reglages.js';
import { creerSuivi } from './suivi.js';

export const NOM = 'interface';
export const URL_STYLE = '/musee/interface/interface.css';
// ce qui garde Échap pour soi : le bandeau du guide, le final, une fenêtre ouverte (guide-conservateur, réglages)
export const OCCUPE = '.guidage:not([hidden]), .fin-1639:not([hidden]), dialog[open]';

// la feuille de style de l'interface, posée une seule fois
export function chargerStyle(doc = globalThis.document, href = URL_STYLE) {
  const tete = doc?.head;
  if (!tete) return null;
  const deja = tete.querySelector(`link[rel="stylesheet"][href="${href}"]`);
  if (deja) return deja;
  const l = doc.createElement('link');
  l.rel = 'stylesheet';
  l.href = href;
  tete.append(l);
  return l;
}

// la lecture : taille du texte, contraste élevé et mouvement réduit, posés en attributs sur <html>
export function appliquerLecture(doc, v) {
  const racine = doc?.documentElement;
  if (!racine) return;
  const poser = (nom, valeur) => (valeur ? racine.setAttribute(nom, valeur) : racine.removeAttribute(nom));
  poser('data-texte', v.texte !== 'normal' ? v.texte : null);
  poser('data-contraste', v.contraste ? 'eleve' : null);
  poser('data-mouvement', v.mouvementReduit ? 'reduit' : null);
}

// une touche du jeu (M, P) : ni dans un champ, ni avec un modificateur, ni tenue
export function toucheJeu(e) {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return null;
  return String(e.key ?? '').toLowerCase();
}

const VIDE = Object.freeze([]);
// le didacticiel attend que le rideau du chargement soit levé, puis encore un instant
export const ATTENTE_DIDACTICIEL = 1.2;

export function creerInterface({ doc = globalThis.document, fenetre = globalThis.window, stockage = undefined } = {}) {
  let coin = null;
  let manette = null;
  let reglages = null;
  let panneau = null;
  let suivi = null;
  let carte = null;
  let planConnu = null;
  let planDe = () => null;
  let desabonner = () => {};
  let didacticiel = null;
  let voile = null;
  let attente = 0;
  const surTouche = (e) => {
    if (!doc.body?.classList?.contains('tactile')) didacticiel?.changerMode('clavier');
    const k = toucheJeu(e);
    // une autre fenêtre ouverte (le guide-conservateur) garde la main
    if (k === 'm' && carte && !doc.querySelector('dialog[open]')) {
      e.preventDefault?.();
      carte.ouvrir();
    } else if (k === 'h' && didacticiel?.actif) didacticiel.passer();
  };
  // le téléphone-manette : les consignes passent à ses boutons ; son curseur de sensibilité va aux réglages
  const surManette = (e) => {
    const d = e?.detail;
    if (d?.type === 'sensibilite') reglages?.definir('regard.manette', d.sens);
    else if (d?.type) didacticiel?.changerMode('manette');
  };
  return {
    nom: NOM,
    monter(ctx = {}) {
      chargerStyle(doc);
      const local = stockage ?? fenetre?.localStorage;
      // le magasin du moteur s'il le donne (il y applique le regard et le son), sinon le nôtre
      reglages = ctx.reglages ?? creerReglages({ stockage: local, fenetre });
      appliquerLecture(doc, reglages.valeurs);
      desabonner = reglages.surChangement((v) => appliquerLecture(doc, v));
      coin = doc.createElement('div');
      coin.className = 'nl-coin';
      const ligne = doc.createElement('div');
      ligne.className = 'nl-coin-ligne';
      (ctx.ui ?? doc.body).append(coin);
      manette = monterBoutonManette({ doc, conteneur: coin });
      // plan et réglages sous le bouton du téléphone, au-dessus de sa fenêtre
      if (manette) manette.bouton.after(ligne);
      else coin.append(ligne);
      // le plan du moteur : par l'API des modules, sinon celui du jeu lancé
      planDe = () => ctx.planActuel?.() ?? fenetre?.__musee?.salles?.plan ?? null;
      suivi = creerSuivi({ doc });
      const aller =
        ctx.aller ??
        (fenetre?.__musee?.teleporter
          ? (p) => {
              ctx.assise?.rendre?.();
              fenetre.__musee.teleporter(p.x, p.z, p.yaw);
              ctx.signalerMouvement?.();
            }
          : null);
      const joueur = ctx.joueur ? () => ({ x: ctx.joueur.position.x, z: ctx.joueur.position.z, cap: ctx.joueur.cap }) : () => null;
      carte = monterCarte({ doc, conteneur: ligne, suivi, planDe, joueur, aller, stockage: local, calme: () => reglages.valeurs.mouvementReduit });
      // Échap est d'abord à ce qui est en cours : se lever, répondre au guide, fermer une fenêtre
      const occupe = () => Boolean(ctx.assise?.assis) || Boolean(manette?.ouvert) || Boolean(doc.querySelector(OCCUPE));
      panneau = monterReglages({ doc, conteneur: ligne, reglages, vue: Boolean(ctx.vue), occupe });
      const mode = doc.body?.classList?.contains('tactile') ? 'tactile' : manette?.connecte ? 'manette' : 'clavier';
      didacticiel = creerDidacticiel({
        doc,
        conteneur: ctx.ui ?? doc.body,
        stockage: local,
        mode,
        lampe: () => ctx.torche?.allumee ?? null,
        carteOuverte: () => Boolean(carte?.ouvert),
        enPause: () => Boolean(panneau?.ouvert || manette?.ouvert),
      });
      voile = doc.querySelector('#voile');
      fenetre?.addEventListener?.('keydown', surTouche);
      fenetre?.addEventListener?.('manette', surManette);
    },
    // à chaque image : la salle où l'on est (relue quatre fois par seconde, rien d'alloué)
    surImage(dt, ctx = {}) {
      if (!suivi || !ctx.joueur) return false;
      planConnu ??= planDe();
      const p = ctx.joueur.position;
      suivi.maj(dt, p.x, p.z, planConnu?.places ?? VIDE);
      if (didacticiel?.actif) didacticiel.maj(dt, p.x, p.z, ctx.joueur.cap);
      else if (didacticiel && !didacticiel.fini && (!voile || voile.classList.contains('leve'))) {
        attente += dt;
        if (attente >= ATTENTE_DIDACTICIEL) didacticiel.demarrer();
      }
      return false;
    },
    get reglages() {
      return reglages;
    },
    get manette() {
      return manette;
    },
    get panneau() {
      return panneau;
    },
    get suivi() {
      return suivi;
    },
    get carte() {
      return carte;
    },
    get didacticiel() {
      return didacticiel;
    },
    demonter() {
      desabonner();
      fenetre?.removeEventListener?.('keydown', surTouche);
      fenetre?.removeEventListener?.('manette', surManette);
      didacticiel?.demonter();
      panneau?.demonter();
      carte?.demonter();
      suivi?.demonter();
      manette?.demonter();
      coin?.remove();
    },
  };
}

// le moteur appelle l'export par défaut pour obtenir le module
export default function module() {
  return creerInterface();
}
