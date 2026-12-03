// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { nettoyer } from '../src/manette/manette.js';
import { ouvrirEcran } from '../www/manette.js';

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
});
