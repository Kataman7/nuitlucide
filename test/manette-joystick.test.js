// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { nettoyer } from '../src/manette/manette.js';
import { ouvrirEcran } from '../www/manette.js';
import { demarrerTelephone, vecteurJoystickTel } from '../www/telephone.js';

describe('le joystick de la manette', () => {
  it('le relais accepte { t: "j" } borné à [-1, 1] et arrondi au centième, et refuse le reste', () => {
    expect(nettoyer(JSON.stringify({ t: 'j', x: 0.12345, y: -2 }))).toEqual({ t: 'j', x: 0.12, y: -1 });
    expect(nettoyer(JSON.stringify({ t: 'j', x: 'a', y: 0 }))).toBeNull();
    expect(nettoyer(JSON.stringify({ t: 'j', x: 0 }))).toBeNull();
  });

  it('l’écran émet un événement « joystick » pour le jeu', () => {
    class FauxSocket extends EventTarget {}
    let socket;
    const WebSocketImpl = vi.fn(function () {
      socket = new FauxSocket();
      return socket;
    });
    const cible = new EventTarget();
    const recus = [];
    cible.addEventListener('manette', (e) => recus.push(e.detail));
    ouvrirEcran({ url: 'ws://x/manette/ws', WebSocketImpl, cible });
    socket.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ t: 'j', n: 1, x: 0.5, y: -1 }) }));
    expect(recus).toEqual([{ type: 'joystick', numero: 1, x: 0.5, y: -1 }]);
  });

  it('le pouce du téléphone donne un vecteur dans le disque unité', () => {
    expect(vecteurJoystickTel(0, -44, 88)).toEqual({ x: 0, y: -0.5 });
    const loin = vecteurJoystickTel(300, 400, 88);
    expect(loin).toEqual({ x: 0.6, y: 0.8 });
    expect(vecteurJoystickTel(10, 10, 0)).toEqual({ x: 0.71, y: 0.71 });
  });

  it('la page du téléphone envoie le joystick pendant le geste, puis un retour au centre', () => {
    document.body.innerHTML = `<form id="rejoindre"><input id="code"></form><p id="etat"></p>
      <div id="commandes" hidden><div id="pave" hidden></div><div id="joystick-tel"><span></span></div></div>`;
    const envoyes = [];
    const socket = Object.assign(new EventTarget(), { readyState: 1, send: (m) => envoyes.push(JSON.parse(m)) });
    const fenetre = { location: { pathname: '/m/AB2C', protocol: 'https:', host: 'x' }, navigator: {}, addEventListener() {} };
    demarrerTelephone(document, { fenetre, WebSocketImpl: function () { return socket; } });
    const joy = document.querySelector('#joystick-tel');
    joy.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 200 });
    // sans connexion ouverte, rien ne part ; on simule la connexion en remplaçant l'envoi par la socket
    document.querySelector('#rejoindre').dispatchEvent(new Event('submit', { cancelable: true }));
    return new Promise((ok) => setTimeout(ok, 0)).then(() => {
      joy.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 0, pointerId: 1 }));
      joy.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }));
      const j = envoyes.filter((m) => m.t === 'j');
      expect(j[0]).toEqual({ t: 'j', x: 0, y: -1 });
      expect(j.at(-1)).toEqual({ t: 'j', x: 0, y: 0 });
      expect(joy.style.getPropertyValue('--jy')).toBe('0');
    });
  });
});
