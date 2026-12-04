// @vitest-environment happy-dom
// Tests de www/musee/monde/souvenir.js : la borne « Ton souvenir du futur », sans texte libre.
import { describe, expect, it, vi } from 'vitest';
import { API, chargerChoix, chargerExposition, chargerSouvenirs, choixDeLEtape, creerParcours, deposerSouvenir, elementCartel, monterBorne } from '../../www/musee/monde/souvenir.js';

const ETAPES = [
  { id: 'domaine', question: 'Dans quel domaine ?', choix: [{ id: 'ocean', libelle: 'Les océans' }, { id: 'forets', libelle: 'Les forêts' }] },
  { id: 'porteurs', question: 'Qui l’a réussi ?', choix: [{ id: 'cm2', libelle: 'Une classe de CM2 de Brest' }] },
  { id: 'reussite', question: 'Qu’ont-ils réussi ?', choix: [{ id: 'repousser', libelle: 'ont fait repousser une forêt' }] },
  { id: 'annee', question: 'En quelle année ?', choix: [{ id: '2038', libelle: '2038' }] },
];
const SOUVENIR = { id: 'x1', numero: 'NL-EPH-0007', titre: 'La forêt de Brest', qui: 'Une classe de CM2 de Brest', annee: '2038', texte: 'Ils ont planté.', quand: '2026-12-04T01:00:00Z' };
const reponse = (corps, ok = true, status = 200) => ({ ok, status, json: async () => corps });

describe('API', () => {
  it('chargerChoix rend les étapes valides, ou null', async () => {
    const envoyer = vi.fn(async () => reponse({ titre: 'T', intro: 'I', etapes: [...ETAPES, { id: 'vide', choix: [] }, null] }));
    const d = await chargerChoix(envoyer);
    expect(envoyer).toHaveBeenCalledWith(`${API}/choix`, undefined);
    expect(d).toMatchObject({ titre: 'T', intro: 'I' });
    expect(d.etapes).toHaveLength(4);
    expect(await chargerChoix(async () => reponse({ etapes: [] }))).toBeNull();
    expect(await chargerChoix(async () => reponse({}, false, 404))).toBeNull();
    expect((await chargerChoix(async () => reponse({ etapes: ETAPES }))).titre).toBe('Ton souvenir du futur');
  });
  it('chargerExposition rend les souvenirs et le nombre de dépôts des visiteurs', async () => {
    expect(await chargerExposition(async () => reponse({ souvenirs: [SOUVENIR], depots: 4 }))).toEqual({ souvenirs: [SOUVENIR], depots: 4 });
    expect(await chargerExposition(async () => reponse({ souvenirs: [SOUVENIR], depots: 'x' }))).toEqual({ souvenirs: [SOUVENIR], depots: null });
    expect(await chargerExposition(async () => reponse({}, false, 500))).toEqual({ souvenirs: [], depots: null });
  });
  it('chargerSouvenirs rend la liste, ou [] en cas d’échec', async () => {
    expect(await chargerSouvenirs(async () => reponse({ souvenirs: [SOUVENIR] }))).toEqual([SOUVENIR]);
    expect(await chargerSouvenirs(async () => reponse({}))).toEqual([]);
    expect(await chargerSouvenirs(async () => Promise.reject(new Error('x')))).toEqual([]);
  });
  it('deposerSouvenir envoie les seuls choix, et dit pourquoi ça échoue', async () => {
    const envoyer = vi.fn(async () => reponse({ souvenir: SOUVENIR }, true, 201));
    expect(await deposerSouvenir({ domaine: 'ocean' }, envoyer)).toEqual({ ok: true, souvenir: SOUVENIR });
    const [url, options] = envoyer.mock.calls[0];
    expect(url).toBe(API);
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toEqual({ choix: { domaine: 'ocean' } });
    expect((await deposerSouvenir({}, async () => reponse({}, false, 429))).erreur).toContain('Un souvenir à la fois');
    expect((await deposerSouvenir({}, async () => reponse({}, false, 400))).erreur).toContain('s’est effacé');
    expect((await deposerSouvenir({}, async () => reponse({}))).ok).toBe(false);
  });
});

describe('creerParcours', () => {
  it('avance d’étape en étape, refuse un choix hors liste, revient en arrière', () => {
    const p = creerParcours(ETAPES);
    expect(p.etape.id).toBe('domaine');
    expect(p.choisir('licorne')).toBe(false);
    expect(p.retour()).toBe(false);
    expect(p.choisir('ocean')).toBe(true);
    expect(p.rang).toBe(1);
    expect(p.retour()).toBe(true);
    expect(p.choix).toEqual({});
    for (const id of ['forets', 'cm2', 'repousser', '2038']) p.choisir(id);
    expect(p.complet).toBe(true);
    expect(p.etape).toBeNull();
    expect(p.phrase()).toBe('Les forêts, Une classe de CM2 de Brest, ont fait repousser une forêt, 2038');
    expect(p.choisir('ocean')).toBe(false);
  });
});

describe('réussites selon le domaine (parDomaine)', () => {
  const PAR_DOMAINE = [
    ETAPES[0],
    { id: 'reussite', question: 'Qu’ont-ils réussi ?', parDomaine: { ocean: [{ id: 'poissons', libelle: 'ont fait revenir les poissons' }], forets: [{ id: 'chenes', libelle: 'ont replanté des chênes' }] } },
  ];
  it('propose les réussites du domaine choisi, et refuse celles d’un autre', () => {
    expect(choixDeLEtape(PAR_DOMAINE[1], {})).toEqual([]);
    expect(choixDeLEtape(PAR_DOMAINE[1], { domaine: 'ocean' })[0].id).toBe('poissons');
    const p = creerParcours(PAR_DOMAINE);
    p.choisir('ocean');
    expect(p.choisir('chenes')).toBe(false);
    expect(p.choisir('poissons')).toBe(true);
    expect(p.phrase()).toBe('Les océans, ont fait revenir les poissons');
  });
  it('chargerChoix garde une étape à parDomaine', async () => {
    const d = await chargerChoix(async () => reponse({ etapes: PAR_DOMAINE }));
    expect(d.etapes.map((e) => e.id)).toEqual(['domaine', 'reussite']);
  });
  it('la borne affiche les réussites du domaine choisi', () => {
    const calque = document.createElement('div');
    const b = monterBorne(calque, { etapes: PAR_DOMAINE, doc: document });
    [...b.element.querySelectorAll('button')].find((x) => x.textContent === 'Les forêts').click();
    expect([...b.element.querySelectorAll('.monde-borne-option')].map((x) => x.textContent)).toEqual(['ont replanté des chênes']);
    b.fermer();
  });
});

describe('elementCartel', () => {
  it('reprend les classes des cartels du site, marqué souvenir du futur', () => {
    const c = elementCartel(document, SOUVENIR);
    expect(c.className).toContain('cartel-futur');
    expect(c.querySelector('.cartel-titre').textContent).toBe('La forêt de Brest');
    expect(c.querySelector('.cartel-date').textContent).toBe('Souvenir du futur, vers 2038');
    expect(c.querySelector('.cartel-mentions').textContent).toBe('NL-EPH-0007');
    const sans = elementCartel(document, {});
    expect(sans.querySelector('.cartel-date').textContent).toBe('Souvenir du futur');
    expect(sans.querySelector('.cartel-mentions')).toBeNull();
  });
});

describe('monterBorne', () => {
  const ouvrir = (options = {}) => {
    const calque = document.createElement('div');
    document.body.append(calque);
    const surDepot = vi.fn();
    const surFermer = vi.fn();
    const envoyer = options.envoyer ?? vi.fn(async () => reponse({ souvenir: SOUVENIR }, true, 201));
    const b = monterBorne(calque, { titre: 'Ton souvenir du futur', intro: 'Choisis.', etapes: ETAPES, envoyer, surDepot, surFermer, doc: document });
    return { b, calque, surDepot, surFermer, envoyer };
  };
  const cliquer = (b, texte) => [...b.element.querySelectorAll('button')].find((x) => x.textContent === texte).click();

  it('est une boîte de dialogue nommée, qui montre l’étape et ses choix', () => {
    const { b } = ouvrir();
    expect(b.element.getAttribute('role')).toBe('dialog');
    expect(b.element.getAttribute('aria-labelledby')).toBe('monde-borne-titre');
    expect(b.element.querySelector('.monde-borne-intro').textContent).toBe('Choisis.');
    expect(b.element.querySelector('.monde-borne-etape').textContent).toBe('Étape 1 sur 4');
    expect(b.element.querySelector('legend').textContent).toBe('Dans quel domaine ?');
    expect(document.activeElement.textContent).toBe('Les océans');
    b.fermer();
  });

  it('compose le souvenir, l’envoie et montre le cartel écrit', async () => {
    const { b, surDepot, surFermer, envoyer } = ouvrir();
    cliquer(b, 'Les forêts');
    expect(b.element.querySelector('.monde-borne-etape').textContent).toBe('Étape 2 sur 4');
    cliquer(b, 'Retour');
    cliquer(b, 'Les océans');
    cliquer(b, 'Une classe de CM2 de Brest');
    cliquer(b, 'ont fait repousser une forêt');
    cliquer(b, '2038');
    expect(b.element.querySelector('.monde-borne-phrase').textContent).toContain('Les océans');
    cliquer(b, 'Écrire mon souvenir');
    expect(b.element.querySelector('[aria-busy="true"]')).not.toBeNull();
    await b.envoi;
    expect(JSON.parse(envoyer.mock.calls[0][1].body).choix).toEqual({ domaine: 'ocean', porteurs: 'cm2', reussite: 'repousser', annee: '2038' });
    expect(surDepot).toHaveBeenCalledWith(SOUVENIR);
    expect(b.element.querySelector('.cartel-titre').textContent).toBe('La forêt de Brest');
    cliquer(b, 'Retourner à la baie');
    expect(surFermer).toHaveBeenCalledTimes(1);
    expect(b.element.isConnected).toBe(false);
    b.fermer();
    expect(surFermer).toHaveBeenCalledTimes(1);
  });

  it('dit l’échec et propose de réessayer', async () => {
    const envoyer = vi.fn(async () => reponse({}, false, 500));
    const { b } = ouvrir({ envoyer });
    for (const t of ['Les océans', 'Une classe de CM2 de Brest', 'ont fait repousser une forêt', '2038', 'Écrire mon souvenir']) cliquer(b, t);
    await b.envoi;
    expect(b.element.querySelector('[role="alert"]').textContent).toContain('s’est effacé');
    envoyer.mockImplementation(async () => reponse({ souvenir: SOUVENIR }));
    cliquer(b, 'Réessayer');
    await b.envoi;
    expect(b.element.querySelector('.cartel')).not.toBeNull();
    b.fermer();
  });

  it('se pilote au clavier (flèches, Échap) et à la manette', () => {
    const { b, surFermer } = ouvrir();
    const touche = (key) => {
      const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      document.activeElement.dispatchEvent(ev);
      return ev;
    };
    expect(document.activeElement.textContent).toBe('Les océans');
    expect(touche('ArrowDown').defaultPrevented).toBe(true);
    expect(document.activeElement.textContent).toBe('Les forêts');
    touche('ArrowUp');
    expect(document.activeElement.textContent).toBe('Les océans');
    expect(touche('a').defaultPrevented).toBe(false);
    // Tab boucle dans la boîte : du dernier bouton au premier, et l'inverse avec Maj
    const tous = [...b.element.querySelectorAll('button')];
    tous.at(-1).focus();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.activeElement.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(tous[0]);
    const maj = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    document.activeElement.dispatchEvent(maj);
    expect(document.activeElement).toBe(tous.at(-1));
    // au milieu, Tab garde son comportement normal
    tous[0].focus();
    const milieu = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.activeElement.dispatchEvent(milieu);
    expect(milieu.defaultPrevented).toBe(false);
    tous[0].focus();
    expect(b.action('suivant')).toBe(true);
    expect(document.activeElement.textContent).toBe('Les forêts');
    b.action('precedent');
    b.action('valider');
    expect(b.parcours.rang).toBe(1);
    b.action('retour');
    expect(b.parcours.rang).toBe(0);
    expect(b.action('danser')).toBe(false);
    touche('Escape');
    expect(surFermer).toHaveBeenCalled();
  });

  it('la manette ferme la borne à la première étape', () => {
    const { b, surFermer } = ouvrir();
    b.action('retour');
    expect(surFermer).toHaveBeenCalled();
  });
});
