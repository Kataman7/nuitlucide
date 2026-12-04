// L'interface du jeu : ce qui rend la visite agréable à prendre en main, en un module branché par l'API des modules
// du moteur (jeu.brancher). Le coin en haut à droite (téléphone-manette, plan, réglages), le plan (M), le panneau
// Réglages (Échap), la carte des commandes (H), le didacticiel de la première visite, la reprise de la visite, le
// mode photo (P), et la lecture (taille du texte, contraste, mouvement réduit). Rien d'affiché qui ne serve ; aucun travail par image
// tant que rien n'est ouvert.
import { monterAide } from './aide.js';
import { monterCarte, zonesDuPlan } from './carte.js';
import { creerDidacticiel } from './didacticiel.js';
import { monterBoutonManette } from './manette.js';
import { monterReglages } from './panneau.js';
import { monterPhoto } from './photo.js';
import { creerProgression, lireVisite, monterReprise, vautReprise } from './progression.js';
import { creerReglages } from './reglages.js';
import { creerSuivi } from './suivi.js';
import { langueVisiteur } from './textes.js';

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
  let progression = null;
  let visiteGardee = null;
  let reprise = null;
  let aller = null;
  let canvasJeu = null;
  let photo = null;
  let lang = 'fr';
  let aide = null;
  const ecrireVisite = () => progression?.ecrire();
  const reprendreSouris = () => {
    if (doc.body?.classList?.contains('tactile')) return;
    try {
      canvasJeu?.requestPointerLock?.()?.catch?.(() => {});
    } catch {
      // refusé : un clic sur la scène la reprendra
    }
  };
  const surTouche = (e) => {
    if (!doc.body?.classList?.contains('tactile')) didacticiel?.changerMode('clavier');
    const k = toucheJeu(e);
    // une autre fenêtre ouverte (le guide-conservateur) garde la main
    const libre = !doc.querySelector('dialog[open]');
    if (k === 'm' && carte && libre && !photo?.actif) {
      e.preventDefault?.();
      carte.ouvrir();
    } else if ((k === 'p' || (k === 'escape' && photo?.actif)) && photo && libre) {
      e.preventDefault?.();
      photo.touche(k);
    } else if ((k === 'h' || k === '?') && aide && libre && !photo?.actif) {
      // la carte des commandes remplace le didacticiel : il a tout dit
      e.preventDefault?.();
      didacticiel?.passer();
      aide.ouvrir();
    }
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
      // la langue du site (préférence de l'accueil) : les libellés de l'interface la suivent
      lang = langueVisiteur(doc, local);
      // le magasin du moteur s'il le donne (il y applique le regard et le son), sinon le nôtre
      reglages = ctx.reglages ?? creerReglages({ stockage: local, fenetre });
      appliquerLecture(doc, reglages.valeurs);
      desabonner = reglages.surChangement((v) => appliquerLecture(doc, v));
      coin = doc.createElement('div');
      coin.className = 'nl-coin';
      if (lang === 'en') coin.lang = 'en';
      const ligne = doc.createElement('div');
      ligne.className = 'nl-coin-ligne';
      (ctx.ui ?? doc.body).append(coin);
      manette = monterBoutonManette({ doc, conteneur: coin, lang });
      // plan et réglages sous le bouton du téléphone, au-dessus de sa fenêtre
      if (manette) manette.bouton.after(ligne);
      else coin.append(ligne);
      // le plan du moteur : par l'API des modules, sinon celui du jeu lancé
      planDe = () => ctx.planActuel?.() ?? fenetre?.__musee?.salles?.plan ?? null;
      suivi = creerSuivi({ doc });
      aller =
        ctx.aller ??
        (fenetre?.__musee?.teleporter
          ? (p) => {
              ctx.assise?.rendre?.();
              fenetre.__musee.teleporter(p.x, p.z, p.yaw);
              ctx.signalerMouvement?.();
            }
          : null);
      const joueur = ctx.joueur ? () => ({ x: ctx.joueur.position.x, z: ctx.joueur.position.z, cap: ctx.joueur.cap }) : () => null;
      carte = monterCarte({ doc, conteneur: ligne, suivi, planDe, joueur, aller, stockage: local, calme: () => reglages.valeurs.mouvementReduit, lang });
      // Échap est d'abord à ce qui est en cours : se lever, répondre au guide, fermer une fenêtre
      const occupe = () => Boolean(ctx.assise?.assis || manette?.ouvert || photo?.actif) || Boolean(doc.querySelector(OCCUPE));
      aide = monterAide({ doc, lang });
      panneau = monterReglages({ doc, conteneur: ligne, reglages, vue: Boolean(ctx.vue), occupe, lang, surCommandes: () => aide.ouvrir() });
      // la photo : la scène du moteur rendue une fois de plus, et le nom de la salle sur le cartouche
      const nomDe = (id) => zonesDuPlan(planDe(), lang).find((z) => z.id === id)?.nom ?? null;
      photo = monterPhoto({
        doc,
        lang,
        conteneur: ligne,
        rendu: () => (ctx.renderer && ctx.scene && ctx.camera ? { renderer: ctx.renderer, scene: ctx.scene, camera: ctx.camera } : null),
        salle: () => (suivi.zone ? nomDe(suivi.zone) : null),
      });
      const mode = doc.body?.classList?.contains('tactile') ? 'tactile' : manette?.connecte ? 'manette' : 'clavier';
      didacticiel = creerDidacticiel({
        doc,
        lang,
        conteneur: ctx.ui ?? doc.body,
        stockage: local,
        mode,
        lampe: () => ctx.torche?.allumee ?? null,
        carteOuverte: () => Boolean(carte?.ouvert),
        enPause: () => Boolean(panneau?.ouvert || manette?.ouvert || (reprise && !reprise.repondu)),
      });
      voile = doc.querySelector('#voile');
      canvasJeu = doc.querySelector('#scene');
      // la visite d'avant : tant que le visiteur n'a pas répondu, on ne l'écrase pas
      progression = creerProgression({ stockage: local, suivi });
      visiteGardee = lireVisite(local);
      if (vautReprise(visiteGardee)) progression.suspendre(true);
      else visiteGardee = null;
      fenetre?.addEventListener?.('pagehide', ecrireVisite);
      fenetre?.addEventListener?.('keydown', surTouche);
      fenetre?.addEventListener?.('manette', surManette);
    },
    // à chaque image : la salle où l'on est (relue quatre fois par seconde, rien d'alloué)
    surImage(dt, ctx = {}) {
      if (!suivi || !ctx.joueur) return false;
      planConnu ??= planDe();
      const p = ctx.joueur.position;
      suivi.maj(dt, p.x, p.z, planConnu?.places ?? VIDE);
      progression?.maj(dt, p.x, p.z, ctx.joueur.cap, Boolean(ctx.assise?.assis));
      if (didacticiel?.actif) {
        didacticiel.maj(dt, p.x, p.z, ctx.joueur.cap);
        return false;
      }
      // le rideau n'est relu que tant qu'une question ou le didacticiel attendent
      const attendu = visiteGardee || (didacticiel && !didacticiel.fini);
      if (!attendu || (voile && !voile.classList.contains('leve'))) return false;
      if (visiteGardee && !reprise) reprise = this.proposerReprise(ctx);
      else if (didacticiel && !didacticiel.fini) {
        attente += dt;
        if (attente >= ATTENTE_DIDACTICIEL) didacticiel.demarrer();
      }
      return false;
    },
    // « Reprendre ta visite ? » : même place, mêmes salles, mêmes souvenirs
    proposerReprise(ctx = {}) {
      const v = visiteGardee;
      visiteGardee = null;
      const nomDe = (id) => zonesDuPlan(planDe(), lang).find((z) => z.id === id)?.nom ?? id;
      return monterReprise({
        lang,
        doc,
        visite: v,
        nomDe,
        surReprendre: () => {
          for (const id of v.visitees) suivi.visitees.add(id);
          for (const id of v.reveillees) suivi.reveillees.add(id);
          ctx.reveil?.restaurer?.(v.reveillees);
          aller?.({ x: v.x, z: v.z, yaw: v.cap });
          progression.suspendre(false);
          reprendreSouris();
        },
        surNouvelle: () => {
          progression.effacer();
          progression.suspendre(false);
          reprendreSouris();
        },
      });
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
    get progression() {
      return progression;
    },
    get reprise() {
      return reprise;
    },
    get photo() {
      return photo;
    },
    get lang() {
      return lang;
    },
    get aide() {
      return aide;
    },
    demonter() {
      desabonner();
      fenetre?.removeEventListener?.('keydown', surTouche);
      fenetre?.removeEventListener?.('manette', surManette);
      fenetre?.removeEventListener?.('pagehide', ecrireVisite);
      ecrireVisite();
      didacticiel?.demonter();
      photo?.demonter();
      aide?.demonter();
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
