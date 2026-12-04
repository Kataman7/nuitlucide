// Manette, côté écran : le téléphone du visiteur pilote la page de l'ordinateur.
// Le serveur relaie (src/manette/manette.js) ; la page du téléphone est /m/<code> (www/telephone.js).
//
// Usage :
//   import { monterPanneau } from '/manette.js';
//   monterPanneau(document.querySelector('#manette'));            // bouton, QR, code, état
//   window.addEventListener('manette', (e) => {
//     const { type, x, y, id, appui, numero } = e.detail;
//     // type 'inclinaison' : x et y entre -1 et 1 (gauche/droite, avant/arrière)
//     // type 'bouton'      : id ('a', 'b'…) et appui (true à l'appui, false au relâchement)
//   });
// Sans téléphone, rien ne change : la page marche comme avant.

export const urlSocket = (loc = globalThis.location) => `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}/manette/ws`;

const borne = (n) => Math.max(-1, Math.min(1, n));

// Orientation du téléphone (degrés) → x, y entre -1 et 1.
// On tient un téléphone penché d'environ 35° vers soi : c'est le neutre ; 40° d'écart donnent le maximum.
export function inclinaison({ b = 0, g = 0 } = {}, neutre = 35, amplitude = 40) {
  return { x: borne(g / amplitude), y: borne((b - neutre) / amplitude) };
}

// Adoucit les secousses : chaque appel rapproche la valeur de la cible d'une fraction k.
export function lisseur(k = 0.15) {
  const v = { x: 0, y: 0 };
  return (cible) => {
    v.x += (cible.x - v.x) * k;
    v.y += (cible.y - v.y) * k;
    return { ...v };
  };
}

export function ouvrirEcran({ url = urlSocket(), WebSocketImpl = globalThis.WebSocket, cible = globalThis.window, surEtat = () => {} } = {}) {
  const ws = new WebSocketImpl(`${url}?role=ecran`);
  const etat = { code: null, telephones: new Set() };
  const emettre = (detail) => cible.dispatchEvent(new CustomEvent('manette', { detail }));

  ws.addEventListener('message', (e) => {
    let m;
    try {
      m = JSON.parse(e.data);
    } catch {
      return;
    }
    if (m.t === 'salon') {
      etat.code = m.code;
      surEtat({ type: 'salon', code: m.code });
    } else if (m.t === 'telephone') {
      if (m.etat === 'connecte') etat.telephones.add(m.numero);
      else etat.telephones.delete(m.numero);
      surEtat({ type: 'telephone', numero: m.numero, etat: m.etat, nombre: etat.telephones.size });
    } else if (m.t === 'p') {
      // stick droit de la manette : vitesse de rotation du regard (l'orientation du téléphone n'agit plus)
      emettre({ type: 'inclinaison', numero: m.n, x: m.x, y: m.y });
    } else if (m.t === 'j') {
      // joystick : x à droite, y vers le bas (pousser vers le haut = avancer) ; au bord, on court
      emettre({ type: 'joystick', numero: m.n, x: m.x, y: m.y });
    } else if (m.t === 'b') {
      emettre({ type: 'bouton', numero: m.n, id: m.id, appui: m.appui });
    } else if (m.t === 'r') {
      // sensibilité du regard réglée sur le téléphone
      emettre({ type: 'sensibilite', numero: m.n, sens: m.sens });
    } else if (m.t === 'aller') {
      // le guide propose une œuvre : le jeu demandera au visiteur
      emettre({ type: 'aller', numero: m.n, oeuvre: m.oeuvre });
    }
  });
  ws.addEventListener('close', () => surEtat({ type: 'ferme' }));

  return {
    etat,
    // Fait vibrer les téléphones connectés (Android ; iOS n'a pas l'API de vibration).
    // la manette contextuelle : ce que le téléphone propose maintenant (mode, titre, actions)
    contexte: (ctx) => {
      if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'ctx', ...ctx }));
    },
    vibrer: (ms = 60) => {
      if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'v', ms }));
    },
    fermer: () => ws.close(),
  };
}

const TEXTES = {
  bouton: 'Piloter avec mon téléphone',
  attente: 'Scannez le QR avec votre téléphone, ou ouvrez l’adresse ci-dessous.',
  connecte: (n) => (n > 1 ? `${n} téléphones connectés.` : 'Téléphone connecté : à toi de jouer.'),
  aucun: 'Téléphone déconnecté. Le QR reste valable.',
  ferme: 'Liaison coupée. Rechargez la page pour recommencer.',
};

// Panneau prêt à poser : un bouton, puis le QR, le code et l'état de la liaison.
export function monterPanneau(element, { ouvrir = ouvrirEcran, base = globalThis.location?.origin ?? '', textes = TEXTES, doc = element.ownerDocument } = {}) {
  element.classList.add('manette');
  element.innerHTML = `<button type="button" class="manette-ouvrir">${textes.bouton}</button>
    <div class="manette-salon" hidden>
      <img class="manette-qr" width="180" height="180" alt="">
      <p class="manette-adresse"></p>
      <p class="manette-etat" role="status" aria-live="polite"></p>
    </div>`;
  const bouton = element.querySelector('.manette-ouvrir');
  const salon = element.querySelector('.manette-salon');
  const etatTexte = element.querySelector('.manette-etat');
  let liaison = null;

  bouton.addEventListener('click', () => {
    if (liaison) return;
    bouton.disabled = true;
    liaison = ouvrir({
      surEtat(ev) {
        if (ev.type === 'salon') {
          const adresse = `${base}/m/${ev.code}`;
          const qr = element.querySelector('.manette-qr');
          qr.src = `/manette/qr.svg?code=${ev.code}`;
          qr.alt = `QR code vers ${adresse}`;
          element.querySelector('.manette-adresse').textContent = `${adresse.replace(/^https?:\/\//, '')} · code ${ev.code}`;
          etatTexte.textContent = textes.attente;
          salon.hidden = false;
          bouton.hidden = true;
        } else if (ev.type === 'telephone') {
          etatTexte.textContent = ev.nombre ? textes.connecte(ev.nombre) : textes.aucun;
          element.dataset.telephones = String(ev.nombre);
        } else if (ev.type === 'ferme') {
          etatTexte.textContent = textes.ferme;
          element.dataset.telephones = '0';
        }
      },
    });
  });

  // un souvenir réveillé fait vibrer les téléphones du salon ; le jeu dit quelle manette afficher
  doc?.addEventListener?.('souvenir-reveille', () => liaison?.vibrer?.(80));
  doc?.addEventListener?.('manette-contexte', (e) => liaison?.contexte?.(e.detail));
  return { liaison: () => liaison };
}
