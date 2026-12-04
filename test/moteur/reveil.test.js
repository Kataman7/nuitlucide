// Tests de www/musee/moteur/reveil.js : une œuvre éclairée 0,8 s se réveille, se rendort dans le noir,
// et l'événement « souvenir-reveille » porte ce qu'écoutent la manette, le compteur et le cartel.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SEUIL_REVEIL, creerReveil, emettreReveil, signalerReveil } from '../../www/musee/moteur/reveil.js';

describe('réveil des œuvres', () => {
  it('se réveille après 0,8 s en pleine lumière, pas avant', () => {
    expect(SEUIL_REVEIL).toBe(0.8);
    const surReveil = vi.fn();
    const r = creerReveil({ surReveil });
    expect(r.maj('a', 1, 0.75)).toEqual({ eveil: 0, progres: 0.9375, eveillee: false });
    expect(surReveil).not.toHaveBeenCalled();
    const apres = r.maj('a', 1, 0.1);
    expect(apres.eveillee).toBe(true);
    expect(apres.progres).toBe(1);
    expect(surReveil).toHaveBeenCalledWith('a', 1);
    expect(r.trouvees).toBe(1);
  });

  it('monte doucement l’éveil jusqu’à 1, à la vitesse demandée', () => {
    const r = creerReveil({ montee: 0.7 });
    r.maj('a', 1, 0.75);
    expect(r.maj('a', 1, 0.1).eveil).toBeCloseTo(0.1 / 0.7, 12);
    expect(r.maj('a', 1, 0.35).eveil).toBeCloseTo(0.45 / 0.7, 12);
    expect(r.maj('a', 1, 1).eveil).toBe(1);
  });

  it('prend plus de temps sous une lumière faible, et ignore une lueur', () => {
    const r = creerReveil();
    // à moitié éclairée : 75 % de la vitesse
    expect(r.maj('a', 0.5, 1).eveillee).toBe(false);
    expect(r.etat('a').lumiere).toBeCloseTo(0.75, 12);
    expect(r.maj('a', 0.5, 0.1).eveillee).toBe(true);
    // 0,15 ou moins compte comme le noir
    for (let i = 0; i < 10; i++) r.maj('b', 0.15, 1);
    expect(r.etat('b')).toMatchObject({ lumiere: 0, eveillee: false, noir: 10 });
  });

  it('oublie peu à peu la lumière reçue quand on détourne la lampe', () => {
    const r = creerReveil();
    r.maj('a', 1, 0.75);
    const noir = r.maj('a', 0, 0.5);
    expect(noir.progres).toBeCloseTo(0.35 / 0.8, 12);
    expect(r.maj('a', 1, 0.4).eveillee).toBe(false);
    // jamais sous zéro
    r.maj('a', 0, 10);
    expect(r.etat('a').lumiere).toBe(0);
  });

  it('se rendort au bout de 9 s de noir, et l’éveil redescend doucement', () => {
    const surSommeil = vi.fn();
    const r = creerReveil({ surSommeil, descente: 3.5 });
    r.maj('a', 1, 2);
    expect(r.maj('a', 0, 8.5)).toMatchObject({ eveil: 1, eveillee: true });
    expect(surSommeil).not.toHaveBeenCalled();
    const endormie = r.maj('a', 0, 0.5);
    expect(endormie.eveillee).toBe(false);
    expect(endormie.eveil).toBeCloseTo(1 - 0.5 / 3.5, 12);
    expect(surSommeil).toHaveBeenCalledWith('a');
    expect(r.maj('a', 0, 1).eveil).toBeCloseTo(1 - 1.5 / 3.5, 12);
    expect(r.maj('a', 0, 10).eveil).toBe(0);
    // le sommeil n'est annoncé qu'une fois
    expect(surSommeil).toHaveBeenCalledTimes(1);
  });

  it('prend par défaut une montée de 0,9 s et une descente de 4 s', () => {
    const r = creerReveil();
    r.maj('a', 1, 0.75);
    expect(r.maj('a', 1, 0.45).eveil).toBeCloseTo(0.5, 12);
    expect(r.maj('a', 1, 0.45).eveil).toBe(1);
    // la descente commence à l'endormissement, au bout de 9 s de noir
    expect(r.maj('a', 0, 8.5).eveil).toBe(1);
    expect(r.maj('a', 0, 0.5)).toEqual({ eveil: 0.875, progres: 0, eveillee: false });
    expect(r.maj('a', 0, 1.5).eveil).toBeCloseTo(0.5, 12);
    expect(r.maj('a', 0, 2).eveil).toBe(0);
  });

  it('remet le compte du noir à zéro dès qu’un rayon revient', () => {
    const surSommeil = vi.fn();
    const r = creerReveil({ surSommeil });
    r.maj('a', 1, 1);
    r.maj('a', 0, 8);
    r.maj('a', 1, 0.1);
    expect(r.etat('a').noir).toBe(0);
    expect(r.maj('a', 0, 8).eveillee).toBe(true);
    expect(surSommeil).not.toHaveBeenCalled();
  });

  it('peut être réveillée à nouveau, sans compter deux fois l’œuvre trouvée', () => {
    const surReveil = vi.fn();
    const r = creerReveil({ surReveil });
    r.maj('a', 1, 1);
    r.maj('a', 0, 9);
    expect(r.etat('a').eveillee).toBe(false);
    r.maj('a', 1, 1);
    expect(surReveil.mock.calls).toEqual([
      ['a', 1],
      ['a', 2],
    ]);
    expect(r.etat('a').reveils).toBe(2);
    expect(r.trouvees).toBe(1);
  });

  it('compte chaque œuvre trouvée, déjà à jour quand le réveil est annoncé', () => {
    const vus = [];
    const r = creerReveil({ surReveil: (id) => vus.push([id, r.trouvees]) });
    r.maj('a', 1, 1);
    r.maj('b', 0, 1);
    r.maj('b', 1, 1);
    r.maj('c', 1, 0.2);
    expect(vus).toEqual([
      ['a', 1],
      ['b', 2],
    ]);
    expect(r.trouvees).toBe(2);
  });

  it('ne se réveille pas deux fois de suite sans s’être endormie', () => {
    const surReveil = vi.fn();
    const r = creerReveil({ surReveil });
    for (let i = 0; i < 5; i++) r.maj('a', 1, 1);
    expect(surReveil).toHaveBeenCalledTimes(1);
  });

  it('rend une copie de l’état, et un état neuf pour une œuvre inconnue', () => {
    const r = creerReveil();
    expect(r.etat('inconnue')).toEqual({ lumiere: 0, noir: 0, eveil: 0, eveillee: false, reveils: 0 });
    const copie = r.etat('inconnue');
    copie.eveillee = true;
    expect(r.etat('inconnue').eveillee).toBe(false);
  });

  it('suit des réglages personnalisés', () => {
    const r = creerReveil({ seuil: 2, sommeil: 1, montee: 2, descente: 1 });
    expect(r.maj('a', 1, 1.5)).toMatchObject({ eveillee: false, progres: 0.75 });
    expect(r.maj('a', 1, 1).eveil).toBeCloseTo(0.5, 12);
    expect(r.maj('a', 0, 1)).toEqual({ eveil: 0, progres: expect.any(Number), eveillee: false });
  });

  it('fonctionne sans aucun écouteur', () => {
    const r = creerReveil();
    expect(() => {
      r.maj('a', 1, 1);
      r.maj('a', 0, 9);
    }).not.toThrow();
  });
});

describe('compteur collectif des réveils', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const reponse = (ok, corps) => ({ ok, json: vi.fn(async () => corps) });

  it('envoie l’œuvre réveillée en POST JSON, sans retenir la page', async () => {
    const envoyer = vi.fn(async () => reponse(true, { id: 'minitel', total: 42 }));
    expect(await signalerReveil('minitel', envoyer)).toEqual({ id: 'minitel', total: 42 });
    expect(envoyer).toHaveBeenCalledWith('/api/souvenirs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'minitel' }),
      keepalive: true,
    });
  });

  it('rend null sur une réponse en erreur ou vide, sans lire le corps', async () => {
    const refus = reponse(false, { erreur: 'trop de requêtes' });
    expect(await signalerReveil('a', async () => refus)).toBeNull();
    expect(refus.json).not.toHaveBeenCalled();
    expect(await signalerReveil('a', async () => undefined)).toBeNull();
  });

  it('ne gêne jamais le jeu : réseau coupé, exception ou corps illisible donnent null', async () => {
    expect(await signalerReveil('a', () => Promise.reject(new Error('hors ligne')))).toBeNull();
    expect(
      await signalerReveil('a', () => {
        throw new TypeError('fetch bloqué');
      }),
    ).toBeNull();
    const illisible = { ok: true, json: () => Promise.reject(new SyntaxError('pas du JSON')) };
    expect(await signalerReveil('a', async () => illisible)).toBeNull();
  });

  it('n’appelle rien sans fonction d’envoi', async () => {
    expect(await signalerReveil('a', null)).toBeNull();
    expect(await signalerReveil('a', 'fetch')).toBeNull();
  });

  it('prend fetch par défaut, et s’en passe s’il manque', async () => {
    const faux = vi.fn(async () => reponse(true, { total: 1 }));
    vi.stubGlobal('fetch', faux);
    expect(await signalerReveil('ville')).toEqual({ total: 1 });
    expect(faux).toHaveBeenCalledTimes(1);
    vi.stubGlobal('fetch', undefined);
    expect(await signalerReveil('ville')).toBeNull();
  });
});

describe('événement souvenir-reveille', () => {
  const oeuvre = {
    id: 'minitel',
    titre: 'Le Minitel',
    annee: 1982,
    type: 'passe',
    resume: 'Un terminal dans chaque foyer.',
    image: 'minitel.webp',
  };

  it('porte l’œuvre et le total trouvé, et rend le détail envoyé', () => {
    const cible = new EventTarget();
    const recu = vi.fn();
    cible.addEventListener('souvenir-reveille', (e) => recu(e.detail));
    const detail = emettreReveil(cible, oeuvre, 3);
    expect(detail).toEqual({
      id: 'minitel',
      titre: 'Le Minitel',
      annee: 1982,
      type: 'passe',
      resume: 'Un terminal dans chaque foyer.',
      trouvees: 3,
    });
    expect(recu).toHaveBeenCalledWith(detail);
  });

  it('n’emporte pas les champs dont les écouteurs n’ont pas besoin', () => {
    const detail = emettreReveil(new EventTarget(), oeuvre, 1);
    expect(detail).not.toHaveProperty('image');
  });
});

describe('la reprise d’une visite', () => {
  it('compte des œuvres déjà réveillées sans rien annoncer', () => {
    const surReveil = vi.fn();
    const r = creerReveil({ surReveil });
    expect(r.restaurer(['a', 'b', 'a', null])).toBe(2);
    expect(r.trouvees).toBe(2);
    expect(r.etat('a')).toMatchObject({ reveils: 1, eveillee: false });
    expect(surReveil).not.toHaveBeenCalled();
    expect(r.restaurer()).toBe(2);
  });
});
