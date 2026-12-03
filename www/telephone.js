// Manette, côté téléphone : page /m/<code> (www/manette.html).
// Envoie l'inclinaison (gyroscope), à défaut un pavé tactile, et les boutons. Reçoit les vibrations.
import { urlSocket } from './manette.js';

export const codeDepuisChemin = (chemin) => (/^\/m\/([a-z0-9]{4})\/?$/i.exec(chemin ?? '')?.[1] ?? '').toUpperCase();

// Vrai au plus `frequence` fois par seconde.
export function limiter(frequence, maintenant = () => globalThis.performance.now()) {
  let dernier = -Infinity;
  return () => {
    const t = maintenant();
    if (t - dernier < 1000 / frequence) return false;
    dernier = t;
    return true;
  };
}

// iOS demande l'accord du visiteur, et seulement pendant un geste (le clic sur « Prendre le contrôle »).
export async function demanderCapteurs(fenetre = globalThis.window) {
  const Orientation = fenetre.DeviceOrientationEvent;
  if (!Orientation) return 'indisponible';
  if (typeof Orientation.requestPermission !== 'function') return 'accorde';
  try {
    return (await Orientation.requestPermission()) === 'granted' ? 'accorde' : 'refuse';
  } catch {
    return 'refuse';
  }
}

const ERREURS = {
  'salon-inconnu': 'Ce code ne correspond à aucun écran ouvert. Vérifiez-le sur l’ordinateur.',
  'salon-plein': 'Quatre téléphones pilotent déjà cet écran.',
  'code-invalide': 'Le code fait 4 caractères, lettres et chiffres.',
};

// position du doigt par rapport au centre du joystick → x et y dans le disque unité, arrondis au centième
export function vecteurJoystickTel(dx, dy, rayon) {
  let x = dx / (rayon || 1);
  let y = dy / (rayon || 1);
  const l = Math.hypot(x, y);
  if (l > 1) {
    x /= l;
    y /= l;
  }
  const c = (n) => Math.round(n * 100) / 100 + 0;
  return { x: c(x), y: c(y) };
}

export function demarrerTelephone(doc = globalThis.document, { fenetre = globalThis.window, WebSocketImpl = globalThis.WebSocket, url = urlSocket(fenetre.location) } = {}) {
  const formulaire = doc.querySelector('#rejoindre');
  const champ = doc.querySelector('#code');
  const etat = doc.querySelector('#etat');
  const commandes = doc.querySelector('#commandes');
  const pave = doc.querySelector('#pave');
  champ.value = codeDepuisChemin(fenetre.location.pathname);
  let ws = null;

  const envoyer = (m) => {
    if (ws?.readyState === 1) ws.send(JSON.stringify(m));
  };
  const dire = (texte) => {
    etat.textContent = texte;
  };

  function suivreInclinaison() {
    const autorise = limiter(30);
    fenetre.addEventListener('deviceorientation', (e) => {
      if (e.beta == null || !autorise()) return;
      envoyer({ t: 'o', a: e.alpha ?? 0, b: e.beta, g: e.gamma ?? 0 });
    });
  }

  function suivrePave() {
    pave.hidden = false;
    const autorise = limiter(30);
    pave.addEventListener('pointermove', (e) => {
      if (!autorise()) return;
      const r = pave.getBoundingClientRect();
      const x = ((e.clientX - r.left) / (r.width || 1)) * 2 - 1;
      const y = ((e.clientY - r.top) / (r.height || 1)) * 2 - 1;
      envoyer({ t: 'p', x, y });
    });
  }

  // joystick : pousser pour marcher, jusqu'au bord pour courir ; retour au centre au relâchement
  const joystick = doc.querySelector('#joystick-tel');
  if (joystick) {
    const autorise = limiter(30);
    const vers = (e) => {
      const r = joystick.getBoundingClientRect();
      const rayon = (r.width || 1) / 2;
      return vecteurJoystickTel(e.clientX - (r.left + rayon), e.clientY - (r.top + rayon), rayon);
    };
    const bouger = (e) => {
      if (!autorise()) return;
      const v = vers(e);
      joystick.style.setProperty('--jx', String(v.x));
      joystick.style.setProperty('--jy', String(v.y));
      envoyer({ t: 'j', x: v.x, y: v.y });
    };
    const relacher = () => {
      joystick.style.setProperty('--jx', '0');
      joystick.style.setProperty('--jy', '0');
      envoyer({ t: 'j', x: 0, y: 0 });
    };
    joystick.addEventListener('pointerdown', (e) => {
      joystick.setPointerCapture?.(e.pointerId);
      bouger(e);
    });
    joystick.addEventListener('pointermove', (e) => {
      if (e.buttons || e.pointerType === 'touch') bouger(e);
    });
    joystick.addEventListener('pointerup', relacher);
    joystick.addEventListener('pointercancel', relacher);
  }

  for (const bouton of doc.querySelectorAll('[data-bouton]')) {
    bouton.addEventListener('pointerdown', () => envoyer({ t: 'b', id: bouton.dataset.bouton, appui: true }));
    bouton.addEventListener('pointerup', () => envoyer({ t: 'b', id: bouton.dataset.bouton, appui: false }));
  }

  formulaire.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = champ.value.trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(code)) return dire(ERREURS['code-invalide']);
    const capteurs = await demanderCapteurs(fenetre);
    fenetre.navigator.wakeLock?.request('screen').catch(() => {}); // l'écran du téléphone reste allumé
    ws = new WebSocketImpl(`${url}?role=telephone&code=${code}`);
    dire('Connexion…');
    ws.addEventListener('message', (ev) => {
      let m;
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (m.t === 'pret') {
        formulaire.hidden = true;
        commandes.hidden = false;
        if (capteurs === 'accorde') suivreInclinaison();
        else suivrePave();
        dire(capteurs === 'accorde' ? 'Connecté. Inclinez votre téléphone.' : 'Connecté. Glissez le doigt sur le pavé.');
        fenetre.navigator.vibrate?.(30);
      } else if (m.t === 'v') {
        fenetre.navigator.vibrate?.(m.ms);
      } else if (m.t === 'fin') {
        dire('L’écran s’est fermé. Scannez un nouveau QR pour recommencer.');
      } else if (m.t === 'erreur') {
        dire(ERREURS[m.raison] ?? 'Connexion refusée.');
      }
    });
    ws.addEventListener('close', () => {
      if (!etat.textContent.startsWith('L’écran')) commandes.hidden = true;
      formulaire.hidden = false;
    });
  });

  return { envoyer, socket: () => ws };
}
