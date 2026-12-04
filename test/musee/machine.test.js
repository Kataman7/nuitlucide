// @vitest-environment happy-dom
// La machine à souvenirs (www/machine.html + www/machine.js) : tirage, rouleaux, gains, guide.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chargerMusee } from '../../src/data/musee.js';
import { creerCaisse } from '../../www/jetons.js';
import {
  alea, bande, commentaireDeRepli, sansAdresses, creerSon, demarrer, epoque, gain, GARANTIE, imageDe, ligneReleve, porteur, probabilites, questionGuide, reglerTirage, rouleaux, texteRacine, tirer,
} from '../../www/machine.js';

const ici = path.dirname(fileURLToPath(import.meta.url));
const html = readFileSync(path.join(ici, '..', '..', 'www', 'machine.html'), 'utf8');
const corps = html.match(/<body[^>]*>([\s\S]*)<\/body>/)[1].replaceAll(/<script[\s\S]*?<\/script>/g, '');
const musee = chargerMusee();
const donnees = { oeuvres: musee.oeuvres, salles: musee.salles };
const legendaire = musee.oeuvres.find((o) => o.rarete === 'légendaire');
const commune = musee.oeuvres.find((o) => o.rarete === 'commune');

afterEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
});

describe('la mécanique', () => {
  it('tire au hasard du navigateur, entre 0 et 1', () => {
    const x = alea({ getRandomValues: (t) => { t[0] = 2 ** 31; return t; } });
    expect(x).toBe(0.5);
    const y = alea();
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThan(1);
  });

  it('range une année dans son époque', () => {
    expect(epoque(2026)).toBe('2026 → 2030');
    expect(epoque(2033)).toBe('2031 → 2035');
    expect(epoque(2040)).toBe('2036 → 2040');
    expect(epoque(2046)).toBe('2041 → 2046');
    expect(epoque(1999)).toBe('1999 → 1999');
  });

  it('raccourcit le porteur au premier groupe', () => {
    expect(porteur('Katalin Karikó et Drew Weissman, puis les équipes')).toBe('Katalin Karikó et Drew Weissman');
    expect(porteur('un très long collectif de chercheuses et de chercheurs venus de partout', 30)).toBe('un très long collectif de…');
    expect(porteur(undefined)).toBe('');
  });

  it('pondère par rareté : la commune sort plus souvent que la légendaire', () => {
    const p = probabilites(musee.oeuvres);
    expect(p.commune + p.rare + p['légendaire']).toBeCloseTo(1);
    expect(p.commune).toBeGreaterThan(p.rare);
    expect(p.rare).toBeGreaterThan(p['légendaire']);
  });

  it('tire une œuvre selon le hasard donné, et garantit la légendaire', () => {
    expect(tirer(musee.oeuvres, 0)).toBe(musee.oeuvres[0]);
    expect(tirer(musee.oeuvres, 0.999999)).toBe(musee.oeuvres.at(-1));
    expect(tirer(musee.oeuvres, 0.5, { garantie: true }).rarete).toBe('légendaire');
    expect(tirer([commune], 1)).toBe(commune);
  });

  it('donne les trois rouleaux d’une œuvre', () => {
    const r = rouleaux(musee.oeuvre('tuile-mer-2034'), musee.salles);
    expect(r.map((x) => x.valeur)).toEqual(['2031 → 2035', musee.salle('climat').nom, 'Un atelier de céramistes et d’hydrologues']);
    expect(rouleaux({ ...commune, salle: 'inconnue' }, musee.salles)[1].valeur).toBe('inconnue');
  });

  it('fabrique une bande qui finit sur la valeur tirée', () => {
    const b = bande(['a', 'b', 'c'], 'c', 5, () => 0);
    expect(b).toEqual(['a', 'a', 'a', 'a', 'c']);
    expect(bande(['c'], 'c', 3)).toEqual(['c', 'c', 'c']);
  });

  it('paie selon la rareté, et rend un jeton pour un doublon', () => {
    expect(gain(commune, true)).toBe(0);
    expect(gain(legendaire, true)).toBe(3);
    expect(gain(commune, false)).toBe(1);
  });

  it('pose au guide une question courte qui cite la visite', () => {
    const q = questionGuide(legendaire, musee.oeuvres.slice(0, 6));
    expect(q.length).toBeLessThanOrEqual(500);
    expect(q).toContain(legendaire.titre);
    expect(q).toContain('déjà réveillé');
    expect(questionGuide(commune)).not.toContain('déjà réveillé');
    expect(questionGuide(commune)).toContain('premier tirage');
    expect(questionGuide(commune)).not.toContain('ce que j’ai déjà vu');
    expect(questionGuide(commune)).toContain('Sans adresse web');
    expect(questionGuide(commune)).not.toContain('rareté commune');
    expect(questionGuide(commune)).toContain('Ne parle pas de sa rareté');
  });

  it('donne au guide et au visiteur la racine réelle du souvenir tiré', () => {
    const film = musee.oeuvre('film-trou-noir-2036');
    expect(questionGuide(film)).toContain('Il est né de « La première image d’un trou noir » (2019).');
    expect(texteRacine(film)).toBe('Ses racines : La première image d’un trou noir, 2019.');
    const tuile = musee.oeuvre('tuile-mer-2034');
    expect(questionGuide(tuile)).not.toContain('Il est né de');
    expect(texteRacine(tuile)).toBe('');
  });

  it('montre l’image de l’œuvre, sinon la photo de sa racine', () => {
    const racine = { visuel: '/assets/r', alt: 'R' };
    expect(imageDe({ visuel: '/assets/o', racine })).toEqual({ visuel: '/assets/o', racine });
    expect(imageDe({ racine })).toBe(racine);
    expect(imageDe({ racine: {} })).toBeNull();
    expect(imageDe(null)).toBeNull();
  });

  it('écrit un commentaire de repli sans répéter la phrase de réveil', () => {
    const c = commentaireDeRepli(legendaire, musee.oeuvres);
    expect(c).toContain('Jackpot');
    expect(c).not.toContain(legendaire.resume);
    expect(c).toMatch(/va voir « .+ »/);
    expect(commentaireDeRepli(commune, [commune])).not.toContain('va voir');
  });
});

describe('le son', () => {
  it('reste muet tant qu’on ne l’allume pas', () => {
    const Contexte = vi.fn(function Contexte() {
      this.currentTime = 0;
      this.destination = {};
    });
    vi.stubGlobal('OscillatorNode', vi.fn(function Osc() { this.connect = (x) => x; this.start = vi.fn(); this.stop = vi.fn(); }));
    vi.stubGlobal('GainNode', vi.fn(function Gain() { this.gain = { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }; this.connect = (x) => x; }));
    const son = creerSon(Contexte);
    son.jackpot();
    expect(Contexte).not.toHaveBeenCalled();
    expect(son.basculer()).toBe(true);
    son.arret(0);
    son.jackpot();
    expect(OscillatorNode).toHaveBeenCalledTimes(4);
    expect(son.basculer()).toBe(false);
    expect(son.actif).toBe(false);
    vi.unstubAllGlobals();
  });
});

function monter(options = {}) {
  document.body.innerHTML = corps;
  const caisse = options.caisse ?? creerCaisse();
  const son = { arret: vi.fn(), jackpot: vi.fn(), basculer: vi.fn(() => true) };
  const machine = demarrer(document, {
    charger: () => Promise.resolve(donnees),
    demanderGuide: options.demanderGuide ?? (() => Promise.resolve({ reponse: 'Un commentaire du guide.' })),
    caisse,
    hasard: options.hasard ?? (() => 0),
    reduit: options.reduit ?? true,
    attendre: options.attendre ?? (() => Promise.resolve()),
    son,
  });
  return { ...machine, caisse, son };
}

describe('la page de la machine', () => {
  it('passe en anglais au bouton, manette, son et jetons compris', async () => {
    const m = monter();
    await m.pret;
    document.getElementById('langue').click();
    expect(document.documentElement.lang).toBe('en');
    expect(document.getElementById('tirer').textContent).toBe('Pull, 1 token');
    expect(document.getElementById('son').textContent).toBe('Sound: off');
    expect(document.getElementById('jetons-pluriel').textContent).toBe('tokens');
    expect(document.querySelector('[data-i18n="machineTitre"]').textContent).toBe('The memory machine');
    expect(document.querySelector('[data-i18n="noteMachine"]').hidden).toBe(false);
    document.getElementById('langue').click();
    expect(document.getElementById('tirer').textContent).toBe('Tirer, 1 jeton');
    localStorage.removeItem('lang');
    document.documentElement.lang = 'fr';
  });

  it('dit d’où viennent les jetons : souvenirs réveillés et lucioles, jamais d’argent', () => {
    expect(html).toContain('en réveillant des souvenirs et en retrouvant des lucioles, un par trouvaille. Aucun argent, jamais.');
    expect(html).toContain('ou retrouve une luciole');
    expect(html).toContain('une réussite de 2026 à 2046');
  });

  it('affiche la table des gains, les jetons et l’album vide', async () => {
    const m = monter();
    await m.pret;
    expect(document.getElementById('chance-legendaire').textContent).toMatch(/%$/);
    expect(document.getElementById('jetons-nombre').textContent).toBe('3');
    expect(document.querySelectorAll('#jetons-pile .jeton')).toHaveLength(3);
    expect(document.getElementById('album-nombre').textContent).toBe(`0 / ${musee.oeuvres.length}`);
    expect(document.getElementById('machine').dataset.etat).toBe('pret');
  });

  it('pose la manette sur un tapis de jeu dont l’inscription dit les vraies règles', async () => {
    const m = monter();
    await m.pret;
    const tapis = document.querySelector('#machine .tapis');
    for (const id of ['tirer', 'son', 'annonce-machine', 'sans-jeton']) expect(tapis.contains(document.getElementById(id))).toBe(true);
    const inscription = tapis.querySelector('.tapis-inscription').textContent;
    expect(inscription).toContain(`Doublon remboursé ${gain(commune, false)} jeton`);
    expect(inscription).toContain(`au ${GARANTIE}e tirage`);
  });

  it('un tirage dépense un jeton, montre l’œuvre, la range et la fait commenter', async () => {
    const m = monter();
    await m.pret;
    const oeuvre = await m.lancer();
    expect(oeuvre).toBe(musee.oeuvres[0]);
    expect(document.getElementById('resultat').hidden).toBe(false);
    expect(document.getElementById('resultat-titre').textContent).toBe(oeuvre.titre);
    expect(document.getElementById('aller-visite').getAttribute('href')).toBe(`/visite#oeuvre-${oeuvre.id}`);
    expect([...document.querySelectorAll('.rouleau-final')].map((e) => e.textContent)).toEqual(rouleaux(oeuvre, musee.salles).map((r) => r.valeur));
    expect(document.getElementById('commentaire').textContent).toBe('Un commentaire du guide.');
    expect(document.getElementById('commentaire-source').textContent).toContain('IA');
    expect(document.getElementById('album-liste').children).toHaveLength(1);
    expect(document.getElementById('annonce-machine').textContent).toContain(oeuvre.titre);
    expect(m.son.arret).toHaveBeenCalledTimes(3);
  });

  it('déclenche le jackpot sur une légendaire et paie trois jetons', async () => {
    const m = monter({ hasard: () => 0.5 });
    await m.pret;
    for (let i = 0; i < GARANTIE - 1; i += 1) m.caisse.collecter(`tirage-${i}`);
    const oeuvre = await m.lancer();
    expect(oeuvre.rarete).toBe('légendaire');
    expect(document.getElementById('machine').hasAttribute('data-jackpot')).toBe(true);
    expect(document.getElementById('resultat-rarete').textContent).toContain('Jackpot');
    expect(m.son.jackpot).toHaveBeenCalled();
    // La mise, le gain du jackpot, puis les 2 jetons du succès « Jackpot ».
    expect(m.caisse.jetons).toBe(3 - 1 + 3 + 2);
    // Le relevé, le plus récent en haut : le gain du jackpot, puis la mise du tirage.
    const lignes = [...document.querySelectorAll('#releve-liste li')].map((li) => [li.textContent, li.dataset.sens]);
    expect(lignes).toEqual([['+2 · succès : Jackpot', 'gain'], ['+3 · Un gain de la machine', 'gain'], ['−1 · Un tirage de la machine', 'mise']]);
    expect(document.getElementById('carnet-bulle').textContent).toBe('Succès\u00a0: Jackpot, +2 jetons.');
    expect(document.getElementById('releve-vide').hidden).toBe(true);
  });

  it('débloque l’album complet quand la quarantième carte entre', async () => {
    const caisse = creerCaisse();
    // Rangées comme des légendaires : la garantie ne s'enclenche pas, le tirage sort la carte manquante.
    for (const o of musee.oeuvres.slice(1)) caisse.collecter(o.id, true);
    const m = monter({ caisse });
    await m.pret;
    await m.lancer();
    expect(caisse.album).toHaveLength(musee.oeuvres.length);
    expect(caisse.historique.map((x) => x.motif)).toContain('succès : L’album complet');
  });

  it('montre un relevé vide au départ, puis suit les jetons gagnés ailleurs', async () => {
    const m = monter();
    await m.pret;
    expect(document.getElementById('releve-vide').hidden).toBe(false);
    m.caisse.luciole(2014);
    expect(document.getElementById('jetons-nombre').textContent).toBe('4');
    expect(document.querySelector('#releve-liste li').textContent).toBe('+1 · Une luciole retrouvée');
    expect(ligneReleve({ n: -2, motif: 'blackjack' })).toBe('−2 · blackjack');
    expect(ligneReleve({ n: 1, motif: 'jeton rendu' })).toBe('+1 · Un jeton rendu par la machine');
  });

  it('montre le visuel de l’œuvre tirée quand elle en a un', async () => {
    const avecVisuel = musee.oeuvres.findIndex((o) => o.visuel);
    const total = musee.oeuvres.slice(0, avecVisuel).reduce((s, o) => s + { commune: 6, rare: 3, 'légendaire': 1 }[o.rarete], 0);
    const tout = musee.oeuvres.reduce((s, o) => s + { commune: 6, rare: 3, 'légendaire': 1 }[o.rarete], 0);
    const m = monter({ hasard: () => (total + 0.5) / tout });
    await m.pret;
    const oeuvre = await m.lancer();
    expect(oeuvre.visuel).toBeTruthy();
    expect(document.getElementById('resultat-visuel').hidden).toBe(false);
    expect(document.querySelector('#resultat-visuel img').getAttribute('src')).toBe(`${oeuvre.visuel}-800.webp`);
  });

  it('se rabat sur le commentaire écrit à l’avance si le guide dort', async () => {
    const m = monter({ demanderGuide: () => Promise.reject(new Error('503')) });
    await m.pret;
    await m.lancer();
    expect(document.getElementById('commentaire-source').textContent).toContain('écrit à l’avance');
    const m2 = monter({ demanderGuide: () => Promise.resolve({}) });
    await m2.pret;
    await m2.lancer();
    expect(document.getElementById('commentaire-source').textContent).toContain('écrit à l’avance');
  });

  it('refuse de tirer sans jeton et dit comment en gagner', async () => {
    const caisse = creerCaisse();
    caisse.depenser(); caisse.depenser(); caisse.depenser();
    const m = monter({ caisse });
    await m.pret;
    expect(document.getElementById('tirer').textContent).toBe('Il te manque un jeton');
    expect(await m.lancer()).toBeNull();
    expect(document.getElementById('sans-jeton').hidden).toBe(false);
    expect(document.getElementById('annonce-machine').textContent).toContain('Réveille un souvenir');
  });

  it('fait vraiment tourner les rouleaux sans le mouvement réduit, et ignore un second clic', async () => {
    const m = monter({ reduit: false, hasard: () => 0.3 });
    await m.pret;
    const premier = m.lancer();
    expect(document.getElementById('machine').getAttribute('aria-busy')).toBe('true');
    expect(await m.lancer()).toBeNull();
    await premier;
    expect(document.getElementById('machine').hasAttribute('aria-busy')).toBe(false);
    expect(document.getElementById('machine').dataset.etat).toBe('arrete');
    expect(document.querySelectorAll('.rouleau-final')).toHaveLength(3);
  });

  it('allume et coupe le son, et signale un musée introuvable', async () => {
    const m = monter();
    await m.pret;
    document.getElementById('son').click();
    expect(document.getElementById('son').getAttribute('aria-pressed')).toBe('true');
    expect(document.getElementById('son').textContent).toBe('Son : allumé');

    document.body.innerHTML = corps;
    const m2 = demarrer(document, { charger: () => Promise.reject(new Error('hors ligne')), son: creerSon(null) });
    await m2.pret;
    expect(document.getElementById('annonce-machine').textContent).toContain('ne trouve pas');
    expect(await m2.lancer()).toBeNull();
  });
});

describe('commentaire du guide', () => {
  it.each([
    ['Un sauvetage hors norme. Source : https://en.wikipedia.org/wiki/2010_Copiap%C3%B3_mining_accident', 'Un sauvetage hors norme.'],
    ['Va voir le télescope (https://example.org/webb) ensuite.', 'Va voir le télescope ensuite.'],
    ['Rien à retirer ici.', 'Rien à retirer ici.'],
    [undefined, ''],
  ])('retire les adresses web brutes : %s', (texte, attendu) => {
    expect(sansAdresses(texte)).toBe(attendu);
  });
});

describe('la machine résiste aux imprévus', () => {
  it('un commentaire tardif n’écrase pas le tirage suivant', async () => {
    const reponses = [];
    const demanderGuide = () => new Promise((resoudre) => { reponses.push(resoudre); });
    const m = monter({ demanderGuide, hasard: () => 0 });
    await m.pret;
    const premier = m.lancer();
    await vi.waitFor(() => expect(reponses).toHaveLength(1));
    const second = m.lancer();
    await vi.waitFor(() => expect(reponses).toHaveLength(2));
    reponses[1]({ reponse: 'Commentaire du second tirage.' });
    await second;
    reponses[0]({ reponse: 'Commentaire du premier tirage, arrivé trop tard.' });
    await premier;
    expect(document.getElementById('commentaire').textContent).toBe('Commentaire du second tirage.');
  });

  it('la garantie tire dans tout le musée quand il n’y a aucune légendaire', () => {
    const sansLegendaire = musee.oeuvres.filter((o) => o.rarete !== 'légendaire');
    expect(tirer(sansLegendaire, 0.5, { garantie: true }).rarete).not.toBe('légendaire');
  });

  it('si les rouleaux se coincent, le jeton est rendu et la machine reste utilisable', async () => {
    let premiere = true;
    const attendre = () => {
      if (!premiere) return Promise.resolve();
      premiere = false;
      return Promise.reject(new Error('coincé'));
    };
    const m = monter({ reduit: false, attendre });
    await m.pret;
    expect(await m.lancer()).toBeNull();
    expect(m.caisse.jetons).toBe(3);
    expect(m.caisse.album).toEqual([]);
    expect(document.getElementById('machine').hasAttribute('aria-busy')).toBe(false);
    expect(document.getElementById('annonce-machine').textContent).toContain('jeton t’est rendu');
    expect(await m.lancer()).toBeTruthy();
  });

  it('désactive la manette et dit pourquoi quand les souvenirs ne chargent pas', async () => {
    document.body.innerHTML = corps;
    const m = demarrer(document, { charger: () => Promise.reject(new Error('hors ligne')), son: creerSon(null) });
    await m.pret;
    expect(document.getElementById('tirer').disabled).toBe(true);
    expect(document.getElementById('tirer').textContent).toBe('Machine en panne');
  });

  it('règle un tirage sans toucher à la caisse', () => {
    const legendaire = musee.oeuvres.find((o) => o.rarete === 'légendaire');
    expect(reglerTirage(legendaire, [])).toEqual({ legendaire: true, nouveau: true, gagne: 3 });
    expect(reglerTirage(legendaire, [legendaire.id])).toEqual({ legendaire: true, nouveau: false, gagne: 4 });
    expect(reglerTirage(musee.oeuvres.find((o) => o.rarete === 'commune'))).toEqual({ legendaire: false, nouveau: true, gagne: 0 });
  });

  it('coupe net un porteur fait d’un seul mot trop long', () => {
    expect(porteur('Supercalifragilisticexpialidocious', 10)).toBe('Supercalif…');
  });
});
