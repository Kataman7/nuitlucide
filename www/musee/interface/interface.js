// L'interface du jeu : ce qui rend la visite agréable à prendre en main, en un module branché par l'API des modules
// du moteur (jeu.brancher). Le coin en haut à droite (téléphone-manette, réglages), le panneau Réglages (Échap), et
// la lecture (taille du texte, contraste, mouvement réduit). Rien d'affiché qui ne serve ; aucun travail par image
// tant que rien n'est ouvert.
import { monterBoutonManette } from './manette.js';
import { monterReglages } from './panneau.js';
import { creerReglages } from './reglages.js';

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

export function creerInterface({ doc = globalThis.document, fenetre = globalThis.window, stockage = undefined } = {}) {
  let coin = null;
  let manette = null;
  let reglages = null;
  let panneau = null;
  let desabonner = () => {};
  return {
    nom: NOM,
    monter(ctx = {}) {
      chargerStyle(doc);
      // le magasin du moteur s'il le donne (il y applique le regard et le son), sinon le nôtre
      reglages = ctx.reglages ?? creerReglages({ stockage: stockage ?? fenetre?.localStorage, fenetre });
      appliquerLecture(doc, reglages.valeurs);
      desabonner = reglages.surChangement((v) => appliquerLecture(doc, v));
      coin = doc.createElement('div');
      coin.className = 'nl-coin';
      (ctx.ui ?? doc.body).append(coin);
      manette = monterBoutonManette({ doc, conteneur: coin });
      // Échap est d'abord à ce qui est en cours : se lever, répondre au guide, fermer une fenêtre
      const occupe = () => Boolean(ctx.assise?.assis) || Boolean(manette?.ouvert) || Boolean(doc.querySelector(OCCUPE));
      panneau = monterReglages({ doc, conteneur: coin, reglages, vue: Boolean(ctx.vue), occupe });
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
    demonter() {
      desabonner();
      panneau?.demonter();
      manette?.demonter();
      coin?.remove();
    },
  };
}

// le moteur appelle l'export par défaut pour obtenir le module
export default function module() {
  return creerInterface();
}
