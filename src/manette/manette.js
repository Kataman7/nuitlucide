// Le téléphone du visiteur devient une manette pour l'écran de l'ordinateur.
//
// 1. La page de l'ordinateur ouvre /manette/ws?role=ecran : le serveur crée un salon
//    et lui répond son code (4 caractères), affiché avec un QR vers /m/<code>.
// 2. Le téléphone ouvre /m/<code>, puis /manette/ws?role=telephone&code=<code>.
// 3. Le serveur relaie : inclinaison, pavé tactile et boutons du téléphone vers l'écran,
//    vibrations de l'écran vers le téléphone. Rien n'est stocké, aucun compte.
//
// Garde-fous : messages de 1 Ko au plus, 60 par seconde par téléphone, valeurs bornées,
// 4 téléphones par salon, origine vérifiée, connexions mortes coupées (ping toutes les 30 s,
// sous le délai d'inactivité de 100 s de Cloudflare).
import { randomInt } from 'node:crypto';
import { renderSVG, renderUnicodeCompact } from 'uqr';
import { WebSocketServer } from 'ws';

export const CHEMIN_SOCKET = '/manette/ws';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sans I, L, O, 0 ni 1 : rien à confondre
const LONGUEUR = 4;
const FORME_CODE = new RegExp(`^[${ALPHABET}]{${LONGUEUR}}$`);

export const codeValide = (code) => typeof code === 'string' && FORME_CODE.test(code);

export function nouveauCode(pris = () => false, tirer = randomInt) {
  for (let essai = 0; essai < 100; essai++) {
    let code = '';
    for (let i = 0; i < LONGUEUR; i++) code += ALPHABET[tirer(ALPHABET.length)];
    if (!pris(code)) return code;
  }
  throw new Error('aucun code libre');
}

// Seuls de vrais nombres passent : null, texte ou booléen sont refusés.
const borner = (valeur, min, max) =>
  typeof valeur === 'number' && Number.isFinite(valeur) ? Math.min(max, Math.max(min, valeur)) : Number.NaN;
const arrondir = (n) => Math.round(n * 100) / 100;

// Message brut du téléphone → message propre à relayer, ou null s'il est invalide.
export function nettoyer(brut) {
  const texte = String(brut ?? '');
  if (texte.length > 300) return null;
  let m;
  try {
    m = JSON.parse(texte);
  } catch {
    return null;
  }
  if (m?.t === 'o') {
    // Orientation en degrés : alpha (boussole), beta (avant/arrière), gamma (gauche/droite).
    const valeurs = [borner(m.a, 0, 360), borner(m.b, -180, 180), borner(m.g, -90, 90)];
    if (valeurs.some(Number.isNaN)) return null;
    const [a, b, g] = valeurs.map(arrondir);
    return { t: 'o', a, b, g };
  }
  if (m?.t === 'p') {
    // Pavé tactile : x et y entre -1 et 1, quand le téléphone n'a pas de gyroscope.
    const x = borner(m.x, -1, 1);
    const y = borner(m.y, -1, 1);
    if (Number.isNaN(x) || Number.isNaN(y)) return null;
    return { t: 'p', x: arrondir(x), y: arrondir(y) };
  }
  if (m?.t === 'j') {
    // Joystick : x vers la droite, y vers le bas de l'écran du téléphone (pousser vers le haut = avancer), entre -1 et 1.
    const x = borner(m.x, -1, 1);
    const y = borner(m.y, -1, 1);
    if (Number.isNaN(x) || Number.isNaN(y)) return null;
    return { t: 'j', x: arrondir(x), y: arrondir(y) };
  }
  if (m?.t === 'b' && typeof m.id === 'string' && /^[a-z0-9-]{1,20}$/.test(m.id)) {
    return { t: 'b', id: m.id, appui: m.appui !== false };
  }
  // réglage de la sensibilité du regard, choisi sur le téléphone
  if (m?.t === 'r') {
    const sens = borner(m.sens, 0.3, 3);
    return Number.isNaN(sens) ? null : { t: 'r', sens: arrondir(sens) };
  }
  // le guide (outil MCP) propose une œuvre : le jeu demande au visiteur avant de l'y mener
  if (m?.t === 'aller' && typeof m.oeuvre === 'string' && /^[a-z0-9-]{1,80}$/.test(m.oeuvre)) {
    return { t: 'aller', oeuvre: m.oeuvre };
  }
  return null;
}

// Au plus `max` messages par seconde.
export function limiteurDebit(max, maintenant = Date.now) {
  let seconde = -1;
  let compte = 0;
  return () => {
    const s = Math.floor(maintenant() / 1000);
    if (s !== seconde) {
      seconde = s;
      compte = 0;
    }
    compte += 1;
    return compte <= max;
  };
}

export function creerSalons({ maxSalons = 500, maxTelephones = 4 } = {}) {
  const salons = new Map();
  return {
    taille: () => salons.size,
    ouvrir(ecran) {
      if (salons.size >= maxSalons) return null;
      const code = nouveauCode((c) => salons.has(c));
      salons.set(code, { ecran, telephones: new Set(), suivant: 1 });
      return code;
    },
    rejoindre(code, telephone) {
      const salon = salons.get(code);
      if (!salon) return { erreur: 'salon-inconnu' };
      if (salon.telephones.size >= maxTelephones) return { erreur: 'salon-plein' };
      salon.telephones.add(telephone);
      return { salon, numero: salon.suivant++ };
    },
    quitter(code, telephone) {
      salons.get(code)?.telephones.delete(telephone);
    },
    telephones: (code) => [...(salons.get(code)?.telephones ?? [])],
    fermer(code) {
      const salon = salons.get(code);
      salons.delete(code);
      return salon ? [...salon.telephones] : [];
    },
  };
}

// Le navigateur envoie toujours Origin : on refuse les pages d'un autre site.
export function origineAutorisee(req) {
  const origine = req.headers.origin;
  if (!origine) return true;
  try {
    return new URL(origine).host === req.headers.host;
  } catch {
    return false;
  }
}

const envoyer = (ws, message) => {
  if (ws?.readyState === 1) ws.send(JSON.stringify(message));
};

export function creerManette({ salons = creerSalons(), intervallePing = 30_000, debitMax = 60 } = {}) {
  // 2 Ko : la plus grande manette contextuelle de l'écran (~1,1 Ko) ; les messages du téléphone restent bornés à 300 caractères par nettoyer
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: false });

  function ecran(ws) {
    const code = salons.ouvrir(ws);
    if (!code) return ws.close(1013, 'complet');
    envoyer(ws, { t: 'salon', code });
    ws.on('message', (donnees) => {
      // L'écran ne peut demander qu'une vibration ou une manette contextuelle, relayées à tous les téléphones du salon.
      const m = nettoyerEcran(donnees);
      if (m) for (const tel of salons.telephones(code)) envoyer(tel, m);
    });
    ws.on('close', () => {
      for (const tel of salons.fermer(code)) {
        envoyer(tel, { t: 'fin' });
        tel.close(1000, 'ecran parti');
      }
    });
  }

  function telephone(ws, code) {
    const r = codeValide(code) ? salons.rejoindre(code, ws) : { erreur: 'code-invalide' };
    if (r.erreur) {
      envoyer(ws, { t: 'erreur', raison: r.erreur });
      return ws.close(1008, r.erreur);
    }
    envoyer(ws, { t: 'pret', numero: r.numero });
    envoyer(r.salon.ecran, { t: 'telephone', numero: r.numero, etat: 'connecte' });
    const autorise = limiteurDebit(debitMax);
    ws.on('message', (donnees) => {
      if (!autorise()) return;
      const m = nettoyer(donnees);
      if (m) envoyer(r.salon.ecran, { ...m, n: r.numero });
    });
    ws.on('close', () => {
      salons.quitter(code, ws);
      envoyer(r.salon.ecran, { t: 'telephone', numero: r.numero, etat: 'parti' });
    });
  }

  function connexion(ws, url) {
    ws.vivant = true;
    ws.on('pong', () => {
      ws.vivant = true;
    });
    const role = url.searchParams.get('role');
    if (role === 'ecran') return ecran(ws);
    if (role === 'telephone') return telephone(ws, String(url.searchParams.get('code') ?? '').toUpperCase());
    return ws.close(1008, 'role inconnu');
  }

  // À brancher sur server.on('upgrade'). Renvoie false si la demande ne concerne pas la manette.
  function upgrade(req, socket, tete) {
    const url = new URL(req.url, 'https://local');
    if (url.pathname !== CHEMIN_SOCKET) return false;
    if (!origineAutorisee(req)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return true;
    }
    wss.handleUpgrade(req, socket, tete, (ws) => connexion(ws, url));
    return true;
  }

  const minuteur = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.vivant) {
        ws.terminate();
        continue;
      }
      ws.vivant = false;
      ws.ping();
    }
  }, intervallePing);
  minuteur.unref();

  return {
    upgrade,
    salons,
    fermer() {
      clearInterval(minuteur);
      for (const ws of wss.clients) ws.terminate();
      wss.close();
    },
  };
}

// une action de la manette contextuelle : { id, libelle, style? }, ou null si une pièce est fausse
function nettoyerAction(a) {
  if (typeof a?.id !== 'string' || !/^[a-z0-9-]{1,20}$/.test(a.id)) return null;
  if (typeof a.libelle !== 'string' || a.libelle.length < 1 || a.libelle.length > 24) return null;
  if (a.style === undefined) return { id: a.id, libelle: a.libelle };
  return typeof a.style === 'string' && /^[a-z-]{1,20}$/.test(a.style) ? { id: a.id, libelle: a.libelle, style: a.style } : null;
}

// Ce que l'écran peut envoyer aux téléphones : une vibration, ou la manette contextuelle (mode, titre, 8 actions au
// plus), tout ou rien. Mêmes règles que le relais edge (test de contrat commun).
export function nettoyerEcran(donnees) {
  try {
    const m = JSON.parse(String(donnees ?? ''));
    if (m?.t === 'v') {
      const ms = borner(m.ms, 10, 400);
      return Number.isNaN(ms) ? null : { t: 'v', ms: Math.round(ms) };
    }
    if (m?.t !== 'ctx' || typeof m.mode !== 'string' || !/^[a-z-]{1,20}$/.test(m.mode)) return null;
    const titre = m.titre ?? '';
    if (typeof titre !== 'string' || titre.length > 40) return null;
    const brutes = m.actions ?? [];
    if (!Array.isArray(brutes) || brutes.length > 8) return null;
    const actions = brutes.map(nettoyerAction);
    return actions.includes(null) ? null : { t: 'ctx', mode: m.mode, titre, actions };
  } catch {
    return null;
  }
}

// QR vers la page manette d'un salon : SVG pour la page, caractères pour curl.
export const urlTelephone = (base, code) => `${String(base).replace(/\/+$/, '')}/m/${code}`;
export const qrSvg = (texte) => renderSVG(texte, { border: 2, pixelSize: 8, ecc: 'M' });
export const qrTexte = (texte) => renderUnicodeCompact(texte, { border: 2, ecc: 'L' });
