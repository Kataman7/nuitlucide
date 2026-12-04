// Guider une visite à distance : un assistant rejoint le salon de la manette avec le code affiché à
// l'écran, comme le ferait un téléphone, propose d'aller voir une œuvre et se retire. L'écran demande
// l'accord du visiteur avant tout déplacement ; rien d'autre n'est envoyé.
import WebSocket from 'ws';
import { CHEMIN_SOCKET, codeValide } from '../manette/manette.js';
import { creerLimite } from './stockage.js';

export const REFUS_PILOTE = {
  'code-invalide': 'Ce code n’a pas la forme attendue : les 4 caractères affichés sur l’écran avec le QR de la manette.',
  'salon-inconnu': 'Aucun écran ouvert avec ce code : vérifie-le avec le visiteur.',
  'salon-plein': 'Quatre manettes pilotent déjà cet écran : demande au visiteur d’en fermer une.',
  rythme: 'Une proposition à la fois : laisse au visiteur le temps de répondre.',
  injoignable: 'Le relais de la manette ne répond pas : réessaie dans un instant.',
};

// L'adresse du relais des manettes, celui que les téléphones joignent.
export const adresseRelais = (site) => `${String(site).replace(/^http/, 'ws')}${CHEMIN_SOCKET}`;

const lire = (donnees) => {
  try {
    return JSON.parse(String(donnees));
  } catch {
    return null;
  }
};

// Un passage au salon : rejoindre, proposer, partir. Rend « ok » ou la raison du refus.
function passer(url, message, delaiMs) {
  return new Promise((resolve) => {
    const liaison = new WebSocket(url, { maxPayload: 1024 });
    let fini = false;
    const finir = (issue) => {
      if (fini) return;
      fini = true;
      clearTimeout(minuteur);
      liaison.close(1000);
      resolve(issue);
    };
    const minuteur = setTimeout(() => finir('injoignable'), delaiMs);
    liaison.on('message', (donnees) => {
      const m = lire(donnees);
      if (m?.t === 'pret') liaison.send(JSON.stringify(message), (e) => finir(e ? 'injoignable' : 'ok'));
      else if (m?.t === 'erreur') finir(Object.hasOwn(REFUS_PILOTE, m.raison) ? m.raison : 'injoignable');
    });
    liaison.on('error', () => finir('injoignable'));
    liaison.on('close', () => finir('injoignable'));
  });
}

export function creerPilote({ relais, delaiMs = 6000, parVisiteur = 20, pauseMs = 8000, maintenant = Date.now } = {}) {
  const visiteurs = creerLimite({ max: parVisiteur, fenetreMs: 10 * 60 * 1000, maintenant });
  const ecrans = creerLimite({ max: 1, fenetreMs: pauseMs, maintenant });
  return async function proposer({ code, oeuvre }, { visiteur = 'inconnu' } = {}) {
    const propre = String(code ?? '').trim().toUpperCase();
    if (!codeValide(propre)) return { refus: 'code-invalide' };
    if (!visiteurs(visiteur) || !ecrans(propre)) return { refus: 'rythme' };
    const issue = await passer(`${relais}?role=telephone&code=${propre}`, { t: 'aller', oeuvre }, delaiMs);
    return issue === 'ok' ? { code: propre } : { refus: issue };
  };
}
