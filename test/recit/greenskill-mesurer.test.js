import { describe, expect, it, vi } from 'vitest';
import {
  argumentsNavigateur,
  Cdp,
  cpuTotal,
  lireArguments,
  mediane,
  mesurerPage,
  metriques,
  resumerImages,
  synthese,
  travailParSeconde,
  trouverNavigateur,
} from '../../greenskill/skills/greenskill-mesurer/scripts/mesurer.mjs';
import { bilan, energieGain, energieTokens, enPhrase, HYPOTHESES } from '../../greenskill/skills/greenskill-mesurer/scripts/bilan.mjs';

/** Fausse WebSocket : garde les messages envoyés, et répond à la demande. */
class FausseSocket {
  constructor() {
    this.envoyes = [];
    this.ecouteur = null;
  }
  addEventListener(_type, rappel) {
    this.ecouteur = rappel;
  }
  send(texte) {
    this.envoyes.push(JSON.parse(texte));
  }
  pousser(message) {
    this.ecouteur({ data: JSON.stringify(message) });
  }
}

describe('mesurer : calculs', () => {
  it('résume les images à partir des horodatages', () => {
    const t = [0, 16, 33, 50, 120];
    const r = resumerImages(t, 1);
    expect(r).toMatchObject({ images: 4, parSeconde: 4, maxMs: 70, longues: 1 });
    expect(r.moyenneMs).toBe(30);
    expect(r.p95Ms).toBe(70);
    expect(resumerImages([5], 1)).toMatchObject({ images: 0, moyenneMs: null });
  });

  it('additionne le CPU de tous les processus', () => {
    expect(cpuTotal({ processInfo: [{ cpuTime: 1.5 }, { cpuTime: 0.5 }, {}] })).toBe(2);
    expect(cpuTotal({})).toBe(0);
  });

  it('transforme les métriques et calcule une médiane', () => {
    expect(metriques({ metrics: [{ name: 'Nodes', value: 42 }] })).toEqual({ Nodes: 42 });
    expect(metriques({})).toEqual({});
    expect(mediane([3, 1, 2])).toBe(2);
    expect(mediane([4, 1, 2, 3])).toBe(2.5);
    expect(mediane([null, undefined])).toBeNull();
  });

  it('calcule le travail du fil principal par seconde', () => {
    const avant = { LayoutDuration: 1, RecalcStyleDuration: 0.5, ScriptDuration: 2, TaskDuration: 4, LayoutCount: 100 };
    const apres = { LayoutDuration: 1.2, RecalcStyleDuration: 0.6, ScriptDuration: 2.5, TaskDuration: 5, LayoutCount: 700 };
    expect(travailParSeconde(avant, apres, 10)).toEqual({ miseEnPageMs: 20, stylesMs: 10, scriptMs: 50, tachesMs: 100, misesEnPage: 60 });
    expect(travailParSeconde({}, {}, 10)).toEqual({ miseEnPageMs: null, stylesMs: null, scriptMs: null, tachesMs: null, misesEnPage: null });
  });

  it('synthétise plusieurs passages par leurs médianes', () => {
    const passage = (cpu) => ({
      url: 'u', chargement: { ko: 10, requetes: 3 }, images: { parSeconde: 60, moyenneMs: 16.7, p95Ms: 17, longues: 0 },
      cpu: { pourcentParSeconde: cpu }, page: { tasMo: 2 },
    });
    const s = synthese([passage(10), passage(30), { ...passage(20), filPrincipal: { miseEnPageMs: 12, misesEnPage: 60 } }]);
    expect(s).toMatchObject({ url: 'u', passages: 3, cpuPourcent: 20, chargementKo: 10, imagesParSeconde: 60, miseEnPageMsParSeconde: 12, misesEnPageParSeconde: 60, stylesMsParSeconde: null });
    expect(s.detail).toHaveLength(3);
  });

  it('coupe la limite d’images seulement sur demande', () => {
    const normal = argumentsNavigateur('/p');
    expect(normal).toContain('--headless=new');
    expect(normal).toContain('--user-data-dir=/p');
    expect(normal).not.toContain('--disable-gpu-vsync');
    expect(argumentsNavigateur('/p', true)).toEqual(expect.arrayContaining(['--disable-gpu-vsync', '--disable-frame-rate-limit']));
    expect(argumentsNavigateur('/p', true).at(-1)).toBe('about:blank');
  });

  it('trouve un navigateur ou explique quoi faire', () => {
    expect(trouverNavigateur({ CHROME_PATH: '/x/chrome' }, (c) => c === '/x/chrome')).toBe('/x/chrome');
    expect(trouverNavigateur({}, (c) => c === '/usr/bin/chromium')).toBe('/usr/bin/chromium');
    expect(() => trouverNavigateur({}, () => false)).toThrow(/CHROME_PATH/);
  });

  it('lit les arguments', () => {
    expect(lireArguments(['https://a.fr', '--duree', '5', '--dpr', '3', '--cliquer', '#go', '--json', 'm.json'])).toMatchObject({
      url: 'https://a.fr', duree: 5, dpr: 3, cliquer: '#go', json: 'm.json', repetitions: 3,
    });
    expect(lireArguments(['u', '--sans-limite']).sansLimite).toBe(true);
    expect(lireArguments(['u']).sansLimite).toBe(false);
    // Attente après le chargement et après chaque action : 2 s par défaut, plus pour une 3D qui charge au clic.
    expect(lireArguments(['u']).attenteMs).toBe(2000);
    expect(lireArguments(['u', '--attenteMs', '12000']).attenteMs).toBe(12000);
    expect(() => lireArguments([])).toThrow(/Usage/);
    expect(() => lireArguments(['u', '--vitesse', '2'])).toThrow(/Option inconnue/);
  });
});

describe('mesurer : client DevTools', () => {
  it('associe les réponses aux demandes et relaie les événements', async () => {
    const socket = new FausseSocket();
    const cdp = new Cdp(socket);
    const reponse = cdp.envoyer('Page.enable', {}, 'S1');
    expect(socket.envoyes[0]).toEqual({ id: 1, method: 'Page.enable', params: {}, sessionId: 'S1' });
    socket.pousser({ id: 1, result: { ok: true } });
    await expect(reponse).resolves.toEqual({ ok: true });

    const erreur = cdp.envoyer('Page.navigate');
    socket.pousser({ id: 2, error: { message: 'refusé' } });
    await expect(erreur).rejects.toThrow('Page.navigate : refusé');

    const vide = cdp.envoyer('Network.enable');
    socket.pousser({ id: 3 });
    await expect(vide).resolves.toEqual({});

    const evenement = cdp.attendre('Page.loadEventFired');
    socket.pousser({ method: 'Page.loadEventFired', params: { timestamp: 1 } });
    await expect(evenement).resolves.toEqual({ timestamp: 1 });
    socket.pousser({ method: 'Autre.evenement' });
  });

  it('abandonne une attente trop longue', async () => {
    vi.useFakeTimers();
    const cdp = new Cdp(new FausseSocket());
    const attente = cdp.attendre('Page.loadEventFired', 1000);
    vi.advanceTimersByTime(1001);
    await expect(attente).rejects.toThrow(/Délai dépassé/);
    vi.useRealTimers();
  });

  it('mesure une page de bout en bout avec un faux navigateur', async () => {
    const ecouteurs = {};
    let cpu = 1;
    const cdp = {
      sur: (m, r) => { ecouteurs[m] = r; },
      attendre: async () => ({}),
      envoyer: vi.fn(async (methode, params, sid) => {
        if (methode === 'Target.createTarget') return { targetId: 'T' };
        if (methode === 'Target.attachToTarget') return { sessionId: 'S' };
        if (methode === 'Page.navigate') {
          ecouteurs['Network.requestWillBeSent']({}, 'S');
          ecouteurs['Network.requestWillBeSent']({}, 'autre');
          ecouteurs['Network.loadingFinished']({ encodedDataLength: 2048 }, 'S');
          ecouteurs['Network.loadingFinished']({}, 'S');
        }
        if (methode === 'SystemInfo.getProcessInfo') {
          cpu += 2;
          return { processInfo: [{ cpuTime: cpu }] };
        }
        if (methode === 'Runtime.evaluate' && params.awaitPromise) return { result: { value: [0, 20, 40] } };
        if (methode === 'Performance.getMetrics') return { metrics: [{ name: 'Nodes', value: 12 }, { name: 'JSHeapUsedSize', value: 3e6 }] };
        expect(sid === 'S' || methode.startsWith('Target') || methode.startsWith('SystemInfo')).toBe(true);
        return {};
      }),
    };
    const r = await mesurerPage(cdp, 'https://a.fr', { duree: 2, dpr: 3, cliquer: '#go', script: 'demarrer()', attenteMs: 0 });
    expect(cdp.envoyer).toHaveBeenCalledWith('Runtime.evaluate', { expression: 'demarrer()' }, 'S');
    expect(r).toMatchObject({
      url: 'https://a.fr', dpr: 3, chargement: { requetes: 1, ko: 2 },
      images: { images: 2, moyenneMs: 20 }, cpu: { secondes: 2, pourcentParSeconde: 100 }, page: { noeudsDom: 12, tasMo: 3 },
    });
    expect(cdp.envoyer).toHaveBeenCalledWith('Emulation.setDeviceMetricsOverride', expect.objectContaining({ deviceScaleFactor: 3 }), 'S');
    expect(cdp.envoyer).toHaveBeenCalledWith('Target.closeTarget', { targetId: 'T' });

    const sansClic = await mesurerPage({ ...cdp, envoyer: async (m) => (m === 'Target.attachToTarget' ? { sessionId: 'S' } : {}) }, 'u', { duree: 1, attenteMs: 0 });
    expect(sansClic.images.images).toBe(0);
    expect(sansClic.page).toEqual({ noeudsDom: null, tasMo: null });
  });
});

describe('bilan : tokens contre gain', () => {
  it('convertit les tokens en énergie', () => {
    expect(energieTokens({ entree: 4000, sortie: 1000, cacheLecture: 40000 })).toBeCloseTo(1 + 1 + 1);
    expect(energieTokens()).toBe(0);
  });

  it('convertit le gain par exécution en énergie', () => {
    const wh = energieGain({ cpuSecondes: 3600, ko: 1024, requetes: 10 });
    expect(wh).toBeCloseTo(HYPOTHESES.wattsParCoeurActif + HYPOTHESES.whParMo + 10 * HYPOTHESES.whParRequete);
    expect(energieGain()).toBe(0);
  });

  it('calcule le seuil de rentabilité', () => {
    const b = bilan({ tokens: { entree: 4000, sortie: 1000 }, gainParExecution: { cpuSecondes: 0.9 }, executionsParJour: 100 });
    expect(b.tokens).toBe(5000);
    expect(b.coutWh).toBe(2);
    expect(b.seuilExecutions).toBe(2000);
    expect(b.seuilJours).toBe(20);
    expect(b.gainWhParAn).toBeCloseTo(36.5, 1);
    expect(enPhrase(b)).toBe('5000 tokens (2 Wh) amortis après 2000 exécution(s), soit 20 jour(s) au volume actuel.');
  });

  it('accepte d’autres hypothèses et signale une intervention sans gain', () => {
    const b = bilan({ tokens: { sortie: 1000 }, gainParExecution: {}, hypotheses: { whParMilleTokensSortie: 2 } });
    expect(b.coutWh).toBe(2);
    expect(b.seuilExecutions).toBeNull();
    expect(enPhrase(b)).toMatch(/non rentable/);
    const sansVolume = bilan({ tokens: { sortie: 1000 }, gainParExecution: { requetes: 1 } });
    expect(sansVolume.seuilJours).toBeNull();
    expect(enPhrase(sansVolume)).toBe('1000 tokens (1 Wh) amortis après 10000 exécution(s).');
  });
});
