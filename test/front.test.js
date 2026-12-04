// @vitest-environment happy-dom
// Tests de l'accueil (www/index.html + www/app.js). SonarCloud compte le JS du
// navigateur dans la couverture : chaque module de www/ a ses tests.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

const ici = path.dirname(fileURLToPath(import.meta.url));
const html = readFileSync(path.join(ici, '..', 'www', 'index.html'), 'utf8');
const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/)[1].replaceAll(/<script[\s\S]*?<\/script>/g, '');

// Vide la file des microtâches sans minuterie (compatible avec les minuteries simulées).
const flush = async () => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

function definir(nom, valeur) {
  Object.defineProperty(navigator, nom, { configurable: true, value: valeur });
}

async function demarrer({ lang, enLigne = true, avecSw = true, reduit = true, introVue = false } = {}) {
  vi.resetModules();
  document.documentElement.lang = 'fr';
  document.body.innerHTML = body;
  localStorage.clear();
  sessionStorage.clear();
  if (lang) localStorage.setItem('lang', lang);
  if (introVue) sessionStorage.setItem('nl-intro', 'vue');
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: reduit })));
  vi.stubGlobal('requestAnimationFrame', vi.fn());
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => enLigne });
  const beacon = vi.fn(() => true);
  definir('sendBeacon', beacon);
  const register = vi.fn(() => Promise.resolve());
  if (avecSw) definir('serviceWorker', { register });
  else delete navigator.serviceWorker;

  const module = await import('../www/app.js');
  await flush();
  return { module, beacon, register, info, hall: document.getElementById('hall') };
}

const touche = (key) => document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('accueil : la page', () => {
  it('est en français, décrite, et ne charge pas la 3D', () => {
    expect(html).toMatch(/<html lang="fr">/);
    expect(html).toMatch(/<meta name="description" content="[^"]{60,}">/);
    expect(html).not.toMatch(/three|importmap|scene3d/i);
  });

  it('se partage avec une carte : image et adresse complètes, grande image', () => {
    expect(html).toContain('<meta property="og:image" content="https://nuitlucide.fr/assets/hall-musee.webp">');
    expect(html).toContain('<meta property="og:url" content="https://nuitlucide.fr/">');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
    expect(html).toMatch(/<meta property="og:image:alt" content="[^"]{20,}">/);
    expect(html).not.toContain('property="og:image" content="/');
  });

  it('mène à la page de sobriété depuis le pied de page, en français et en anglais', () => {
    document.body.innerHTML = body;
    const lien = document.querySelector('.accueil-pied a[href="/sobriete"]');
    expect(lien.dataset.i18n).toBe('sobriete');
    expect(lien.textContent).toBe('Sobriété');
  });

  it('ouvre deux portes : le musée en 3D et la visite sans 3D', () => {
    document.body.innerHTML = body;
    const liens = [...document.querySelectorAll('#portes a')].map((a) => [a.textContent, a.getAttribute('href')]);
    expect(liens).toEqual([['Entrer dans le musée', '/musee/'], ['Visite sans 3D', '/visite']]);
    expect(document.querySelectorAll('h1')).toHaveLength(1);
    expect(document.getElementById('theme')).toBeNull();
  });
});

describe('accueil : les lucioles en direct', () => {
  it('dit combien de lucioles visitent le musée, au singulier, au pluriel, ou invite à être la première', async () => {
    const { module } = await demarrer({ introVue: true });
    expect(module.texteDirect(0)).toContain('sois la première ce soir');
    expect(module.texteDirect(1)).toBe('Une luciole visite le musée en ce moment.');
    expect(module.texteDirect(3)).toBe('3 lucioles visitent le musée en ce moment.');
    expect(module.texteDirect(3, module.DICT.en)).toBe('3 fireflies are visiting the museum right now.');
  });

  it('se rafraîchit toutes les 30 s quand la page est visible, et se tait si l’appel échoue', async () => {
    const { module } = await demarrer({ introVue: true });
    const ligne = document.getElementById('lucioles-direct');
    let reponse = Promise.resolve({ lucioles: 2 });
    let tic;
    const suivi = module.suivreLucioles(document, { charger: () => reponse, planifier: (fn, ms) => { tic = fn; expect(ms).toBe(module.RAFRAICHIR_LUCIOLES); } });
    await suivi.rafraichir();
    expect(ligne.hidden).toBe(false);
    expect(ligne.textContent).toBe('2 lucioles visitent le musée en ce moment.');
    reponse = Promise.reject(new Error('hors ligne'));
    tic();
    await flush();
    expect(ligne.hidden).toBe(true);
    reponse = Promise.resolve({ lucioles: 'beaucoup' });
    await suivi.rafraichir();
    expect(ligne.hidden).toBe(true);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    const charger = vi.fn();
    await module.suivreLucioles(document, { charger, planifier: () => {} }).rafraichir();
    expect(charger).not.toHaveBeenCalled();
    delete document.visibilityState;
  });

  it('suit la langue choisie', async () => {
    const { module } = await demarrer({ introVue: true });
    const suivi = module.suivreLucioles(document, { charger: () => Promise.resolve({ lucioles: 1 }), planifier: () => {} });
    await suivi.rafraichir();
    document.documentElement.lang = 'en';
    suivi.afficher();
    expect(document.getElementById('lucioles-direct').textContent).toBe('One firefly is visiting the museum right now.');
    document.documentElement.lang = 'fr';
  });
});

describe('accueil : l’intro 2046', () => {
  it('tape 2046, l’efface, puis montre le hall et retient qu’elle a été vue', async () => {
    const { module, hall } = await demarrer({ introVue: true });
    hall.dataset.phase = 'debut';
    const annee = document.getElementById('annee-intro');
    annee.textContent = '';
    sessionStorage.clear();
    const phases = [];
    const intro = module.creerIntro(hall, { attendre: async () => { phases.push(hall.dataset.phase); } });
    await intro.jouer();
    expect(annee.textContent).toBe('2046');
    expect(annee.hasAttribute('data-efface')).toBe(true);
    expect(phases).toContain('intro');
    expect(phases).toContain('efface');
    expect(hall.dataset.phase).toBe('final');
    expect(intro.fini).toBe(true);
    expect(sessionStorage.getItem('nl-intro')).toBe('vue');
  });

  it('s’arrête net quand on la passe en cours de route', async () => {
    const { module, hall } = await demarrer({ introVue: true });
    const annee = document.getElementById('annee-intro');
    annee.textContent = '';
    let intro;
    intro = module.creerIntro(hall, { attendre: async () => { if (annee.textContent === '2035') intro.terminer(); } });
    await intro.jouer();
    expect(annee.textContent).toBe('2035');
    expect(hall.dataset.phase).toBe('final');
    intro.terminer();
    expect(hall.dataset.phase).toBe('final');
  });

  it('traverse les années une à une, de 2026 à 2046', async () => {
    const { module } = await demarrer({ introVue: true });
    const annees = module.anneesDuVoyage();
    expect(annees).toHaveLength(21);
    expect([annees[0], annees.at(-1)]).toEqual(['2026', '2046']);
  });

  it('ouvre d’abord le prompt de Pythie, champ prêt à écrire', async () => {
    const { hall } = await demarrer({ reduit: false });
    expect(hall.dataset.phase).toBe('prompt');
    expect(document.activeElement.id).toBe('prompt-question');
    expect(document.querySelector('label[for="prompt-question"]').textContent).toContain('n’importe laquelle');
  });

  it('projette en 2046 quelle que soit la question, et le dit', async () => {
    vi.useFakeTimers();
    const { hall } = await demarrer({ reduit: false });
    document.getElementById('prompt-question').value = 'Quel temps fera-t-il demain ?';
    document.getElementById('prompt-ia').requestSubmit();
    expect(document.getElementById('prompt-reponse').textContent).toBe('Pythie réfléchit…');
    await vi.advanceTimersByTimeAsync(1000);
    expect(document.getElementById('prompt-reponse').textContent).toContain('Je t’envoie la chercher en 2046');
    await vi.advanceTimersByTimeAsync(10000);
    expect(document.getElementById('annee-intro').textContent).toBe('2046');
    expect(hall.dataset.phase).toBe('final');
    vi.useRealTimers();
  });

  it('répond même à une question vide, et en anglais', async () => {
    const { module } = await demarrer({ introVue: true });
    expect(module.reponsePythie('   ')).toContain('Même une question vide');
    expect(module.reponsePythie('hello', module.DICT.en)).toContain('find it in 2046');
  });

  it('avec le mouvement réduit, répond puis va droit au hall, sans faire défiler les années', async () => {
    const { hall } = await demarrer({ reduit: true });
    expect(hall.dataset.phase).toBe('prompt');
    document.getElementById('prompt-ia').requestSubmit();
    await flush();
    expect(hall.dataset.phase).toBe('final');
    expect(document.getElementById('prompt-reponse').textContent).toContain('2046');
    expect(document.getElementById('annee-intro').textContent).toBe('');
    // Parler à Pythie est le premier succès du carnet de visite.
    expect(JSON.parse(localStorage.getItem('nl-carnet')).debloques).toContain('pythie');
  });

  it('ne répond qu’une fois, même si l’on renvoie la question', async () => {
    const { module, hall } = await demarrer({ introVue: true });
    hall.dataset.phase = 'prompt';
    const attendre = vi.fn(async () => {});
    const intro = module.creerIntro(hall, { attendre, reduit: true });
    await Promise.all([intro.envoyer('a'), intro.envoyer('b')]);
    expect(intro.fini).toBe(true);
    await intro.envoyer('c');
    intro.ouvrir();
    expect(hall.dataset.phase).toBe('final');
    expect(attendre).not.toHaveBeenCalled();
  });

  it('ne se rejoue pas dans la même visite', async () => {
    const { hall } = await demarrer({ reduit: false, introVue: true });
    expect(hall.dataset.phase).toBe('final');
  });

  it('se passe au bouton, à Échap ou en tabulant vers les portes', async () => {
    vi.useFakeTimers();
    let r = await demarrer({ reduit: false });
    document.getElementById('passer').click();
    expect(r.hall.dataset.phase).toBe('final');
    expect(document.activeElement.id).toBe('portes');

    r = await demarrer({ reduit: false });
    touche('Escape');
    expect(r.hall.dataset.phase).toBe('final');

    r = await demarrer({ reduit: false });
    document.querySelector('#portes a').dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(r.hall.dataset.phase).toBe('final');
    vi.useRealTimers();
  });
});

describe('accueil : secrets', () => {
  it('taper 1639 allume tout le musée et l’annonce', async () => {
    const { hall } = await demarrer();
    ['1', '6', 'a', '1', '6', '3'].forEach(touche);
    expect(hall.dataset.lampe).not.toBe('plein-feu');
    touche('9');
    expect(hall.dataset.lampe).toBe('plein-feu');
    expect(document.getElementById('annonce').textContent).toBe('Il est 16 h 39 : tout le musée s’allume.');
  });

  it('écouterCode se détache', async () => {
    const { module } = await demarrer();
    const action = vi.fn();
    const cible = new EventTarget();
    const arreter = module.ecouterCode(cible, '12', action);
    cible.dispatchEvent(Object.assign(new Event('keydown'), { key: '1' }));
    cible.dispatchEvent(Object.assign(new Event('keydown'), { key: '2' }));
    arreter();
    cible.dispatchEvent(Object.assign(new Event('keydown'), { key: '1' }));
    cible.dispatchEvent(Object.assign(new Event('keydown'), { key: '2' }));
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('laisse un message dans la console', async () => {
    const { info } = await demarrer();
    expect(info.mock.calls[0][0]).toContain('adresse mail');
  });
});

describe('accueil : un souvenir au hasard', () => {
  const oeuvres = [
    { id: 'a-2010', titre: 'Œuvre A', annee: 2010, type: 'reelle' },
    { id: 'b-2040', titre: 'Œuvre B', annee: 2040, type: 'futur' },
  ];

  it('tire une œuvre et propose d’aller la voir, dans la visite ou en 3D', async () => {
    const { module } = await demarrer();
    const oeuvre = await module.souvenirAuHasard(document, { charger: () => Promise.resolve({ oeuvres }), hasard: () => 0.9 });
    expect(oeuvre.id).toBe('b-2040');
    const sortie = document.getElementById('hasard-resultat');
    expect(sortie.hidden).toBe(false);
    expect(sortie.textContent).toContain('« Œuvre B » (vers 2040)');
    const liens = [...sortie.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(liens).toEqual(['/visite#oeuvre-b-2040', '/musee/#oeuvre-b-2040']);
  });

  it('dit quand le hasard ne trouve rien', async () => {
    const { module } = await demarrer();
    expect(await module.souvenirAuHasard(document, { charger: () => Promise.reject(new Error('hors ligne')) })).toBeNull();
    expect(document.getElementById('hasard-resultat').textContent).toContain('n’a rien trouvé');
    expect(await module.souvenirAuHasard(document, { charger: () => Promise.resolve({ oeuvres: [] }) })).toBeNull();
  });

  it('se lance au clic, en anglais aussi', async () => {
    await demarrer({ lang: 'en' });
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ json: () => Promise.resolve({ oeuvres: [oeuvres[0]] }) })));
    document.getElementById('hasard').click();
    await vi.waitFor(() => expect(document.getElementById('hasard-resultat').textContent).toContain('Chance picked « Œuvre A » (2010).'));
  });
});

describe('accueil : la bande-annonce', () => {
  it('apparaît avec le script, et ne charge rien avant le clic', async () => {
    await demarrer();
    expect(document.getElementById('ouvrir-bande').hidden).toBe(false);
    expect(document.querySelector('video')).toBeNull();
  });

  it('s’ouvre au clic : contrôles, aucun préchargement, affiche et sous-titres', async () => {
    await demarrer();
    const dialogue = document.getElementById('bande-annonce');
    dialogue.showModal = vi.fn(() => dialogue.setAttribute('open', ''));
    document.getElementById('ouvrir-bande').click();
    const video = document.querySelector('#bande-video video');
    expect(video.controls).toBe(true);
    expect(video.preload).toBe('none');
    expect(video.autoplay).toBe(false);
    expect(video.getAttribute('crossorigin')).toBe('anonymous');
    expect(video.poster).toMatch(/^https:\/\/medias\.nuitlucide\.fr\//);
    expect(video.querySelector('track').getAttribute('kind')).toBe('captions');
    expect(dialogue.showModal).toHaveBeenCalled();
    document.getElementById('ouvrir-bande').click();
    expect(document.querySelectorAll('#bande-video video')).toHaveLength(1);
  });

  it('se ferme et arrête la vidéo, même sans dialogue natif', async () => {
    const { module } = await demarrer();
    const dialogue = document.getElementById('bande-annonce');
    dialogue.showModal = undefined;
    dialogue.close = undefined;
    const video = module.ouvrirBandeAnnonce(document);
    expect(dialogue.hasAttribute('open')).toBe(true);
    video.pause = vi.fn();
    document.getElementById('fermer-bande').click();
    expect(video.pause).toHaveBeenCalled();
    expect(dialogue.hasAttribute('open')).toBe(false);
    dialogue.dispatchEvent(new Event('close'));
    expect(video.pause).toHaveBeenCalledTimes(2);
  });
});

describe('accueil : langue', () => {
  it('démarre en français et bascule en anglais', async () => {
    await demarrer();
    expect(document.documentElement.lang).toBe('fr');
    document.getElementById('langue').click();
    expect(document.documentElement.lang).toBe('en');
    expect(document.querySelector('[data-i18n="entrer"]').textContent).toBe('Enter the museum');
    expect(document.getElementById('langue').textContent).toBe('Français');
    expect(localStorage.getItem('lang')).toBe('en');
    touche('1'); touche('6'); touche('3'); touche('9');
    expect(document.getElementById('annonce').textContent).toBe('It is 4:39 pm: the whole museum lights up.');
    document.getElementById('langue').click();
    expect(document.documentElement.lang).toBe('fr');
  });

  it('reprend la langue enregistrée', async () => {
    await demarrer({ lang: 'en' });
    expect(document.querySelector('[data-i18n="visite"]').textContent).toBe('Visit without 3D');
  });

  it('a les mêmes clés en français et en anglais', async () => {
    const { module } = await demarrer();
    expect(Object.keys(module.DICT.en).sort()).toEqual(Object.keys(module.DICT.fr).sort());
  });

  it('se passe d’un stockage bloqué', async () => {
    const { module } = await demarrer();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqué'); });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqué'); });
    expect(() => module.setLang('en')).not.toThrow();
    expect(() => module.demarrer()).not.toThrow();
  });
});

describe('accueil : hors ligne et erreurs', () => {
  it('montre la bannière hors ligne et la cache au retour du réseau', async () => {
    await demarrer({ enLigne: false });
    const banniere = document.getElementById('hors-ligne');
    expect(banniere.hidden).toBe(false);
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
    globalThis.dispatchEvent(new Event('online'));
    expect(banniere.hidden).toBe(true);
  });

  it('enregistre le service worker quand le navigateur le permet', async () => {
    const { register } = await demarrer();
    expect(register).toHaveBeenCalledWith('/sw.js');
  });

  it('fonctionne sans service worker', async () => {
    const { hall } = await demarrer({ avecSw: false });
    expect(hall.dataset.phase).toBe('prompt');
  });

  it('remonte les erreurs JS et les promesses rejetées au journal', async () => {
    const { beacon } = await demarrer();
    globalThis.dispatchEvent(new ErrorEvent('error', { message: 'boum', filename: '/app.js', lineno: 3, error: new Error('boum') }));
    const rejet = new Event('unhandledrejection');
    Object.defineProperty(rejet, 'reason', { value: new Error('promesse') });
    globalThis.dispatchEvent(rejet);
    const rejetBrut = new Event('unhandledrejection');
    Object.defineProperty(rejetBrut, 'reason', { value: 'texte' });
    globalThis.dispatchEvent(rejetBrut);
    expect(beacon).toHaveBeenCalledWith('/api/logs/client', expect.any(Blob));
    const messages = await Promise.all(beacon.mock.calls.map(([, blob]) => blob.text()));
    expect(messages.some((m) => m.includes('"boum"'))).toBe(true);
    expect(messages.some((m) => m.includes('"promesse"'))).toBe(true);
    expect(messages.some((m) => m.includes('"texte"'))).toBe(true);
  });
});
