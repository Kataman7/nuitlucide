// @vitest-environment happy-dom
// Assistant côté page : www/assistant.js avec un faux fetch.
import { afterEach, describe, expect, it, vi } from 'vitest';
import oeuvres from '../src/data/oeuvres.json' with { type: 'json' };
import { avecLiens, creerGarde, GARDE, lireOeuvre, monterAssistant, ouvrirGuide, resumeEntree, suggestionsPour, SUGGESTIONS } from '../www/assistant.js';

const flush = () => new Promise((r) => setTimeout(r, 0));
const reponse = (status, corps) => Promise.resolve({ ok: status < 400, status, json: () => (corps === undefined ? Promise.reject(new Error('vide')) : Promise.resolve(corps)) });

function monter(fetchImpl, options = {}) {
  const element = document.createElement('div');
  document.body.append(element);
  const fenetre = { matchMedia: () => ({ matches: options.reduit ?? true }) };
  const assistant = monterAssistant(element, { fetchImpl, fenetre, pause: () => Promise.resolve(), compteur: false, suggestions: [], garde: null, ...options });
  const lignes = () => [...element.querySelectorAll('.assistant-fil li')].map((li) => `${li.className}|${li.textContent}`);
  return { element, assistant, lignes };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('assistant côté page', () => {
  it('résume l’entrée d’un outil en une ligne', () => {
    expect(resumeEntree({ q: 'vélo', limite: 3 })).toBe('q: "vélo", limite: 3');
    expect(resumeEntree()).toBe('');
    expect(resumeEntree({ t: 'x'.repeat(200) })).toHaveLength(118);
  });

  it('affiche chaque outil MCP appelé, son résultat puis la réponse, et garde l’historique', async () => {
    const fetchImpl = vi.fn(() => reponse(200, {
      reponse: 'Il y a un vélo.',
      etapes: [
        { type: 'outil', nom: 'rechercher', entree: { q: 'vélo' } },
        { type: 'resultat', erreur: false, apercu: '1 élément' },
        { type: 'resultat', erreur: true, apercu: '' },
        { type: 'texte', texte: 'Il y a un vélo.' },
      ],
    }));
    const { element, assistant, lignes } = monter(fetchImpl, { suggestions: ['Que trouve-t-on ici ?'] });
    element.querySelector('input').value = '  Un vélo ?  ';
    element.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    await flush();
    expect(lignes()).toEqual([
      'assistant-question|Un vélo ?',
      'assistant-outil|Outil MCP appelé : rechercher(q: "vélo")',
      'assistant-resultat|Résultat : 1 élément',
      'assistant-erreur|Résultat : (vide)',
      'assistant-reponse|Il y a un vélo.',
    ]);
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ question: 'Un vélo ?', historique: [] });
    expect(assistant.historique).toEqual([{ role: 'user', texte: 'Un vélo ?' }, { role: 'assistant', texte: 'Il y a un vélo.' }]);

    // Suggestion : remplit et envoie. L'historique ne garde que les 6 derniers messages.
    element.querySelector('form').requestSubmit = function () { this.dispatchEvent(new Event('submit', { cancelable: true })); };
    for (let i = 0; i < 3; i++) {
      element.querySelector('.assistant-suggestions button').click();
      await flush();
      await flush();
    }
    expect(JSON.parse(fetchImpl.mock.calls[1][1].body).question).toBe('Que trouve-t-on ici ?');
    expect(assistant.historique).toHaveLength(6);
    expect(element.querySelector('button[type="submit"]').disabled).toBe(false);
  });

  it('ignore une question vide et marque une pause entre les étapes si le mouvement est permis', async () => {
    const pause = vi.fn(() => Promise.resolve());
    const fetchImpl = vi.fn(() => reponse(200, { reponse: 'R', etapes: [{ type: 'outil', nom: 'o', entree: {} }] }));
    const { element } = monter(fetchImpl, { reduit: false, pause });
    element.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    expect(fetchImpl).not.toHaveBeenCalled();
    await monter(fetchImpl, { reduit: false, pause }).assistant.demander('Q');
    expect(pause).toHaveBeenCalledWith(280);
  });

  it('dit pourquoi ça échoue : refus, clé absente, réponse illisible, réseau coupé', async () => {
    const quota = monter(() => reponse(429, { erreur: 'Trop de questions.' }));
    await quota.assistant.demander('Q');
    expect(quota.lignes().at(-1)).toBe('assistant-erreur|Trop de questions.');

    const sansCle = monter(() => reponse(503, {}));
    await sansCle.assistant.demander('Q');
    expect(sansCle.lignes().at(-1)).toBe('assistant-erreur|L’assistant ne répond pas.');
    expect(sansCle.element.querySelector('form').hidden).toBe(true);

    const illisible = monter(() => reponse(200, undefined));
    await illisible.assistant.demander('Q');
    expect(illisible.lignes().at(-1)).toBe('assistant-reponse|Réponse illisible : réessaie.');

    const coupe = monter(() => Promise.reject(new Error('réseau')));
    await coupe.assistant.demander('Q');
    expect(coupe.lignes().at(-1)).toBe('assistant-erreur|Connexion perdue. Réessaie.');
  });

  it('propose quatre questions, une par outil, et rend les sources cliquables', () => {
    const element = document.createElement('div');
    monterAssistant(element, { fetchImpl: () => reponse(200, {}), fenetre: window, compteur: false, garde: null });
    expect([...element.querySelectorAll('.assistant-suggestions button')].map((b) => b.textContent)).toEqual(SUGGESTIONS);
    expect(SUGGESTIONS).toHaveLength(4);

    const li = avecLiens(document, document.createElement('li'), 'Source : https://www.esa.int/Rosetta. <b>non</b> javascript:alert(1)');
    expect([...li.querySelectorAll('a')].map((a) => [a.href, a.rel])).toEqual([['https://www.esa.int/Rosetta', 'noopener noreferrer']]);
    expect(li.querySelector('b')).toBeNull();
    expect(li.textContent).toBe('Source : https://www.esa.int/Rosetta. <b>non</b> javascript:alert(1)');
  });

  it('laisse hors du lien toute la ponctuation qui suit une adresse', () => {
    const texte = `(voir https://exemple.org/a.b?c=1)]!?. Puis https://exemple.org/${'.'.repeat(5000)}`;
    const li = avecLiens(document, document.createElement('li'), texte);
    expect([...li.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['https://exemple.org/a.b?c=1', 'https://exemple.org/']);
    expect(li.textContent).toBe(texte);
  });

  it('affiche le compteur collectif et le rafraîchit quand un souvenir est réveillé', async () => {
    let total = 4;
    const fetchImpl = vi.fn((url) => {
      if (url === '/api/souvenirs') return reponse(200, { total });
      total += 1;
      return reponse(200, { reponse: 'Réveillé.', etapes: [{ type: 'outil', nom: 'reveiller_souvenir', entree: { id: 'a' } }] });
    });
    const vus = [];
    document.body.addEventListener('souvenirs', (e) => vus.push(e.detail.total));
    const { element, assistant } = monter(fetchImpl, { compteur: true, fenetre: Object.assign(window, { matchMedia: () => ({ matches: true }) }) });
    await flush();
    const affichage = element.querySelector('.assistant-compteur');
    expect(affichage.textContent).toBe('Souvenirs réveillés par les visiteurs : 4');
    await assistant.demander('Réveille un souvenir');
    expect(affichage.textContent).toBe('Souvenirs réveillés par les visiteurs : 5');
    expect(vus).toEqual([4, 5]);
  });

  it('se passe du compteur s’il ne répond pas, et n’envoie qu’une question à la fois', async () => {
    const panne = monter(() => Promise.reject(new Error('réseau')), { compteur: true });
    await flush();
    expect(panne.element.querySelector('.assistant-compteur').hidden).toBe(true);
    const refus = monter(() => reponse(500, {}), { compteur: true });
    await flush();
    expect(refus.element.querySelector('.assistant-compteur').hidden).toBe(true);

    const fetchImpl = vi.fn(() => new Promise(() => {}));
    const { element, assistant } = monter(fetchImpl);
    assistant.demander('Un');
    assistant.demander('Deux');
    element.querySelector('input').value = 'Trois';
    element.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(element.querySelector('input').value).toBe('Trois');
  });
});

describe('le guide par-dessus la scène 3D', () => {
  // L'œuvre que la scène désigne est lue dans les collections, jamais recopiée ici.
  const [{ id, titre, annee, type }] = oeuvres;
  const eclairee = { id, titre, annee, type };

  function ouvrir(options = {}) {
    const fetchImpl = vi.fn(() => reponse(200, { reponse: 'R', etapes: [{ type: 'outil', nom: 'reveiller_souvenir', entree: { id, confirmer: true } }] }));
    const guide = ouvrirGuide({ fetchImpl, compteur: false, garde: null, pause: () => Promise.resolve(), ...options });
    const suggestions = () => [...guide.element.querySelectorAll('.assistant-suggestions button')].map((b) => b.textContent);
    return { guide, fetchImpl, suggestions };
  }

  it('ouvre une fenêtre modale autour de l’œuvre éclairée et la joint à la question', async () => {
    const vus = [];
    const noter = (e) => vus.push([e.type, e.detail?.oeuvre?.id ?? e.detail?.id]);
    for (const nom of ['guide-ouvert', 'guide-ferme', 'guide-reveil']) window.addEventListener(nom, noter);
    const onFermer = vi.fn();
    const { guide, fetchImpl, suggestions } = ouvrir({ oeuvre: eclairee, onFermer });
    const { element } = guide;
    expect(element.open).toBe(true);
    expect(element.querySelector('.guide-borne-contexte').textContent).toBe(`Dans ta lampe : « ${titre} » (${annee})`);
    expect(suggestions()).toEqual(suggestionsPour(eclairee));
    await guide.assistant.demander('Réveille-le');
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body).historique).toEqual([{ role: 'contexte', oeuvre: id }]);

    element.querySelector('.guide-borne-fermer').click();
    await flush();
    expect(element.open).toBe(false);
    expect(onFermer).toHaveBeenCalledTimes(1);
    expect(vus).toEqual([['guide-ouvert', id], ['guide-reveil', id], ['guide-ferme', undefined]]);
    for (const nom of ['guide-ouvert', 'guide-ferme', 'guide-reveil']) window.removeEventListener(nom, noter);
  });

  it('garde la conversation d’une ouverture à l’autre, sans œuvre éclairée la seconde fois', async () => {
    const premier = ouvrir({ oeuvre: { id: 'futur', titre: 'Un océan guéri', type: 'futur' } });
    expect(premier.suggestions()[0]).toBe('Raconte-moi « Un océan guéri » : d’où vient ce souvenir ?');
    expect(premier.guide.element.querySelector('.guide-borne-contexte').textContent).toBe('Dans ta lampe : « Un océan guéri »');
    await premier.guide.assistant.demander('Q');
    premier.guide.fermer();
    premier.guide.fermer();

    const second = ouvrirGuide({ oeuvre: { id: 'x' } });
    expect(second.element).toBe(premier.guide.element);
    expect(document.querySelectorAll('dialog.guide-borne, #guide-borne-style')).toHaveLength(2);
    expect(second.element.querySelector('.guide-borne-contexte').hidden).toBe(true);
    expect([...second.element.querySelectorAll('.assistant-suggestions button')].map((b) => b.textContent)).toEqual(SUGGESTIONS);
    expect(second.element.querySelectorAll('.assistant-question')).toHaveLength(1);
    await second.assistant.demander('Encore');
    expect(JSON.parse(premier.fetchImpl.mock.calls[1][1].body).historique.map((m) => m.role)).toEqual(['user', 'assistant']);
  });

  it('prend la souris au jeu à l’ouverture et la lui rend à la fermeture, sans laisser passer les touches', async () => {
    const canvas = document.createElement('canvas');
    canvas.requestPointerLock = vi.fn(() => Promise.reject(new Error('sans geste')));
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => canvas });
    document.exitPointerLock = vi.fn();
    const lacher = vi.fn();
    const touches = [];
    window.addEventListener('blur', lacher);
    const ecoute = (e) => touches.push(e.key);
    window.addEventListener('keydown', ecoute);

    const { guide } = ouvrir({ fenetre: Object.assign(window, { matchMedia: () => ({ matches: true }) }) });
    expect(document.exitPointerLock).toHaveBeenCalledTimes(1);
    expect(lacher).toHaveBeenCalled();
    const champ = guide.element.querySelector('input');
    for (const key of ['z', 'e', 'Escape']) champ.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    expect(touches).toEqual(['Escape']);
    guide.fermer();
    await flush();
    expect(canvas.requestPointerLock).toHaveBeenCalledTimes(1);

    window.removeEventListener('blur', lacher);
    window.removeEventListener('keydown', ecoute);
    delete document.pointerLockElement;
    delete document.exitPointerLock;
  });

  it('annonce au musée la visite que le guide a composée, avec son lien cliquable', async () => {
    const visite = { code: 'ABC234', titre: 'La ronde du gardien', lien: 'https://nuitlucide.fr/parcours/ABC234', oeuvres: [{ id: 'a', titre: 'A' }] };
    const vues = [];
    const noter = (e) => vues.push(e.detail);
    window.addEventListener('visite-guidee', noter);
    const fetchImpl = () => reponse(200, { reponse: 'Suis-moi.', etapes: [{ type: 'resultat', erreur: false, apercu: `Prête : ${visite.lien}`, visite }] });
    const { guide } = ouvrir({ fetchImpl });
    await guide.assistant.demander('Compose-moi une visite.');
    expect(vues).toEqual([visite]);
    expect(guide.element.querySelector('.assistant-resultat a').href).toBe(visite.lien);
    window.removeEventListener('visite-guidee', noter);
  });

  it('au doigt, ne fait pas surgir le clavier ; rouvert, ne s’annonce pas deux fois ; ses boutons gardent les touches', () => {
    const origine = window.matchMedia;
    const annonces = [];
    const touches = [];
    const noter = () => annonces.push('ouvert');
    const ecoute = (e) => touches.push(e.key);
    window.addEventListener('guide-ouvert', noter);
    window.addEventListener('keydown', ecoute);
    const { guide } = ouvrir({ fenetre: Object.assign(window, { matchMedia: () => ({ matches: false }) }) });
    expect(document.activeElement).toBe(guide.element);
    ouvrirGuide();
    expect(annonces).toHaveLength(1);
    const bouton = guide.element.querySelector('.guide-borne-fermer');
    for (const key of ['z', 'Escape']) bouton.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    expect(touches).toEqual(['Escape']);
    guide.fermer();
    window.removeEventListener('guide-ouvert', noter);
    window.removeEventListener('keydown', ecoute);
    window.matchMedia = origine;
  });

  it('garde les lettres dans le champ, même monté dans la fenêtre d’une autre page', () => {
    const { element } = monter(() => reponse(200, {}));
    const touches = [];
    const ecoute = (e) => touches.push(e.key);
    window.addEventListener('keydown', ecoute);
    const champ = element.querySelector('input');
    for (const key of ['z', 'q', 'f', 'ArrowLeft', 'Escape']) champ.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    expect(touches).toEqual(['Escape']);
    window.removeEventListener('keydown', ecoute);
  });

  it('ne garde de l’œuvre qu’un identifiant et un titre bornés', () => {
    expect(lireOeuvre(null)).toBeNull();
    expect(lireOeuvre({ id: 'a', titre: '  ' })).toBeNull();
    const o = lireOeuvre({ id: 'a'.repeat(200), titre: 't'.repeat(300), annee: '2019', type: 'autre' });
    expect([o.id.length, o.titre.length, o.annee, o.type]).toEqual([80, 120, null, 'reelle']);
  });
});

describe('garde invisible du guide', () => {
  // Un Turnstile de poche : il rend un jeton, signale une erreur ou ne répond jamais.
  function fauxTurnstile(suite = 'jeton') {
    let options;
    let n = 0;
    return {
      render: vi.fn((boite, o) => {
        if (suite === 'casse') throw new Error('widget');
        options = o;
        return 'w1';
      }),
      execute: vi.fn(() => {
        if (suite === 'jeton') queueMicrotask(() => options.callback(`jeton-${++n}`));
        if (suite === 'erreur') queueMicrotask(() => options['error-callback']('600010'));
        if (suite === 'perime') queueMicrotask(() => options['expired-callback']());
      }),
      reset: vi.fn(),
      options: () => options,
    };
  }

  function guide(fenetre, reglages = {}) {
    const fetchImpl = vi.fn(() => reponse(200, { reponse: 'R', etapes: [] }));
    const element = document.createElement('div');
    document.body.append(element);
    const garde = creerGarde(element, { fenetre, ...reglages });
    const assistant = monterAssistant(element, { fetchImpl, fenetre: { matchMedia: () => ({ matches: true }) }, compteur: false, suggestions: [], garde });
    const entetes = (i = 0) => fetchImpl.mock.calls[i][1].headers;
    return { element, assistant, entetes };
  }

  it('envoie un jeton neuf à chaque question, dans un widget caché dessiné une seule fois', async () => {
    const turnstile = fauxTurnstile();
    const inserer = vi.fn();
    const { element, assistant, entetes } = guide({ turnstile }, { inserer });
    await assistant.demander('Un');
    await assistant.demander('Deux');
    expect([entetes(0)['X-Turnstile'], entetes(1)['X-Turnstile']]).toEqual(['jeton-1', 'jeton-2']);
    expect(turnstile.render).toHaveBeenCalledTimes(1);
    expect(turnstile.reset).toHaveBeenCalledWith('w1');
    expect(turnstile.options()).toMatchObject({ sitekey: GARDE.cle, action: 'guide', execution: 'execute' });
    expect(turnstile.render.mock.calls[0][0].hidden).toBe(true);
    expect(element.contains(turnstile.render.mock.calls[0][0])).toBe(true);
    expect(inserer).not.toHaveBeenCalled();
    expect(GARDE.attente).toBe(2500);
  });

  it.each([
    ['le script ne charge pas', {}, { inserer: () => Promise.resolve(false) }],
    ['le script charge sans widget', {}, { inserer: () => Promise.resolve(true) }],
    ['le jeton dépasse le délai', { turnstile: fauxTurnstile('muet') }, { attente: 5 }],
    ['le widget signale une erreur', { turnstile: fauxTurnstile('erreur') }, {}],
    ['le jeton est périmé', { turnstile: fauxTurnstile('perime') }, {}],
    ['le widget casse', { turnstile: fauxTurnstile('casse') }, {}],
  ])('envoie la question sans l’en-tête quand %s', async (_cas, fenetre, reglages) => {
    const { element, assistant, entetes } = guide(fenetre, reglages);
    await assistant.demander('Q');
    expect(entetes()).toEqual({ 'Content-Type': 'application/json' });
    expect(element.querySelector('.assistant-erreur')).toBeNull();
    expect(element.querySelector('.assistant-reponse').textContent).toBe('R');
  });

  it('ne charge rien de tiers avant que le visiteur écrive, puis réessaie à l’envoi après un échec', async () => {
    const ajout = vi.spyOn(document.head, 'append').mockImplementation(() => {});
    const fenetre = { matchMedia: () => ({ matches: true }) };
    const element = document.createElement('div');
    const fetchImpl = vi.fn(() => reponse(200, { reponse: 'R', etapes: [] }));
    const assistant = monterAssistant(element, { fetchImpl, fenetre, compteur: false, suggestions: [] });
    expect(ajout).not.toHaveBeenCalled();

    const champ = element.querySelector('input');
    champ.dispatchEvent(new Event('focus'));
    expect(ajout).not.toHaveBeenCalled(); // ouvrir le guide ou entrer dans le champ ne suffit pas
    champ.dispatchEvent(new Event('input'));
    expect(ajout).toHaveBeenCalledTimes(1);
    const [premier] = ajout.mock.calls[0];
    expect([premier.src, premier.async]).toEqual([GARDE.script, true]);
    premier.onerror();
    await flush();

    champ.dispatchEvent(new Event('input'));
    expect(ajout).toHaveBeenCalledTimes(1); // pas un nouvel essai à chaque lettre
    const envoi = assistant.demander('Q');
    expect(ajout).toHaveBeenCalledTimes(2);
    fenetre.turnstile = fauxTurnstile();
    ajout.mock.calls[1][0].onload();
    await envoi;
    expect(fetchImpl.mock.calls[0][1].headers['X-Turnstile']).toBe('jeton-1');
    ajout.mockRestore();
  });
});
