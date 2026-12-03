import { describe, expect, it } from 'vitest';
import { aiguiller, cachePour, candidats, cleDurable, cleSecours, clientTerminal, dureeCacheEdge, gardableEnSecours, originEnPanne } from '../../edge/aiguillage.js';

const NAVIGATEUR = { accept: 'text/html,application/xhtml+xml,*/*;q=0.8', 'user-agent': 'Mozilla/5.0 Chrome/131' };
const route = (adresse, { methode = 'GET', entetes = NAVIGATEUR, manetteEdge = true } = {}) =>
  aiguiller({ methode, url: new URL(adresse), entetes: new Headers(entetes), manetteEdge }).type;

describe('aiguillage', () => {
  it('sert les pages et fichiers du site depuis l’edge', () => {
    expect(route('https://nuitlucide.fr/')).toBe('statique');
    expect(route('https://nuitlucide.fr/musee/')).toBe('statique');
    expect(route('https://nuitlucide.fr/styles.css')).toBe('statique');
    expect(route('https://nuitlucide.fr/visite', { methode: 'HEAD' })).toBe('statique');
  });

  it('envoie à l’origine tout ce qui est vivant ou écrit', () => {
    for (const chemin of ['/api/musee', '/api', '/mcp', '/admin/logs', '/sante']) expect(route(`https://nuitlucide.fr${chemin}`)).toBe('origine');
    expect(route('https://nuitlucide.fr/api/souvenirs', { methode: 'POST' })).toBe('origine');
    expect(route('https://nuitlucide.fr/', { methode: 'OPTIONS' })).toBe('origine');
  });

  it('envoie tout client terminal à l’origine, qui répond en texte', () => {
    expect(route('https://nuitlucide.fr/', { entetes: { accept: '*/*', 'user-agent': 'curl/8.5.0' } })).toBe('origine');
    expect(route('https://nuitlucide.fr/musee/', { entetes: { 'user-agent': 'Wget/1.21' } })).toBe('origine');
    expect(route('https://nuitlucide.fr/?format=text')).toBe('origine');
    expect(route('https://nuitlucide.fr/?format=html', { entetes: { 'user-agent': 'curl/8' } })).toBe('statique');
  });

  it('sert les fichiers depuis l’edge même avec « Accept: */* » (modules JavaScript des navigateurs, curl d’un fichier)', () => {
    const module = { accept: '*/*', 'user-agent': 'Mozilla/5.0 Chrome/131' };
    expect(route('https://nuitlucide.fr/musee/moteur/jeu.js', { entetes: module })).toBe('statique');
    expect(route('https://nuitlucide.fr/musee/3d/medias.json', { entetes: module })).toBe('statique');
    expect(route('https://nuitlucide.fr/styles.css', { entetes: { accept: '*/*', 'user-agent': 'curl/8' } })).toBe('statique');
    expect(route('https://nuitlucide.fr/', { entetes: module })).toBe('origine');
    expect(route('https://nuitlucide.fr/labo', { entetes: module })).toBe('origine');
    expect(route('https://nuitlucide.fr/api/musee.json', { entetes: module })).toBe('origine');
  });

  it('renvoie un navigateur venu en http vers https, mais sert curl en http', () => {
    const r = aiguiller({ methode: 'GET', url: new URL('http://nuitlucide.fr/musee/?a=1'), entetes: new Headers(NAVIGATEUR) });
    expect(r).toEqual({ type: 'redirection', vers: 'https://nuitlucide.fr/musee/?a=1' });
    expect(route('http://nuitlucide.fr/', { entetes: { 'user-agent': 'curl/8' } })).toBe('origine');
    expect(route('http://nuitlucide.fr/api/x', { methode: 'POST' })).toBe('origine');
  });

  it('prend en charge la manette à l’edge, ou la laisse à l’origine sur demande', () => {
    expect(route('https://nuitlucide.fr/manette/ws?role=ecran')).toBe('manette-socket');
    expect(route('https://nuitlucide.fr/manette/qr.svg?code=ABCD')).toBe('manette-qr');
    expect(route('https://nuitlucide.fr/m/ABCD')).toBe('manette-page');
    expect(route('https://nuitlucide.fr/m')).toBe('manette-page');
    expect(route('https://nuitlucide.fr/m/ABCD/plus')).toBe('statique');
    expect(route('https://nuitlucide.fr/m/ABCD', { entetes: { 'user-agent': 'curl/8' } })).toBe('origine');
    expect(route('https://nuitlucide.fr/manette/ws', { manetteEdge: false })).toBe('origine');
    expect(route('https://nuitlucide.fr/m/ABCD', { manetteEdge: false })).toBe('origine');
    expect(route('https://nuitlucide.fr/manette/qr.svg?code=ABCD', { manetteEdge: false })).toBe('origine');
  });

  it('reconnaît un client terminal comme le serveur', () => {
    expect(clientTerminal(new URL('https://x/'), new Headers({ 'user-agent': 'HTTPie/3' }))).toBe(true);
    expect(clientTerminal(new URL('https://x/'), new Headers(NAVIGATEUR))).toBe(false);
    expect(clientTerminal(new URL('https://x/'), new Headers())).toBe(true);
  });
});

describe('fichiers candidats', () => {
  it('suit express.static : index des dossiers, extension .html, redirection des dossiers', () => {
    expect(candidats('/')).toEqual([{ fichier: '/index.html' }]);
    expect(candidats('/musee/')).toEqual([{ fichier: '/musee/index.html' }]);
    expect(candidats('/styles.css')).toEqual([{ fichier: '/styles.css' }]);
    expect(candidats('/credits')).toEqual([
      { fichier: '/credits' },
      { fichier: '/credits.html' },
      { fichier: '/credits/index.html', rediriger: '/credits/' },
    ]);
  });
});

describe('cache navigateur', () => {
  it('revalide pages, styles et scripts ; garde bibliothèques et médias une semaine', () => {
    expect(cachePour('/index.html')).toBe('no-cache');
    expect(cachePour('/musee/moteur/musee.js')).toBe('no-cache');
    expect(cachePour('/styles.css')).toBe('no-cache');
    expect(cachePour('/manifest.webmanifest')).toBe('no-cache');
    expect(cachePour('/vendor/three/three.module.js')).toBe('public, max-age=604800');
    expect(cachePour('/assets/hall.webp')).toMatch(/max-age=604800/);
    expect(cachePour('/musee/3d/salle.glb')).toMatch(/max-age=604800/);
  });
});

describe('cache court à l’edge', () => {
  it('ne vise que les lectures calculées au démarrage du serveur, sans paramètres', () => {
    const u = (c) => new URL(`https://nuitlucide.fr${c}`);
    expect(dureeCacheEdge('GET', u('/api/musee'))).toBe(60);
    expect(dureeCacheEdge('GET', u('/visite'))).toBe(60);
    expect(dureeCacheEdge('GET', u('/api/voix'))).toBe(300);
    expect(dureeCacheEdge('GET', u('/api/musee?x=1'))).toBe(0);
    expect(dureeCacheEdge('POST', u('/api/musee'))).toBe(0);
    expect(dureeCacheEdge('GET', u('/api/souvenirs'))).toBe(0);
  });
});

describe('secours quand l’origine tombe', () => {
  it('reconnaît les réponses de panne', () => {
    expect(originEnPanne(null)).toBe(true);
    for (const statut of [502, 504, 521, 522, 530]) expect(originEnPanne({ status: statut })).toBe(true);
    for (const statut of [200, 404, 503, 500]) expect(originEnPanne({ status: statut })).toBe(false);
  });

  it('ne garde que les lectures publiques réussies', () => {
    const ok = (entetes = {}) => new Response('x', { status: 200, headers: entetes });
    const url = (c) => new URL(`https://nuitlucide.fr${c}`);
    expect(gardableEnSecours('GET', url('/visite'), ok())).toBe(true);
    expect(gardableEnSecours('GET', url('/api/musee'), ok({ 'cache-control': 'no-cache' }))).toBe(true);
    expect(gardableEnSecours('POST', url('/api/musee'), ok())).toBe(false);
    expect(gardableEnSecours('GET', url('/admin/logs'), ok())).toBe(false);
    expect(gardableEnSecours('GET', url('/mcp'), ok())).toBe(false);
    expect(gardableEnSecours('GET', url('/sante'), ok())).toBe(false);
    expect(gardableEnSecours('GET', url('/visite'), new Response('x', { status: 404 }))).toBe(false);
    expect(gardableEnSecours('GET', url('/visite'), ok({ 'set-cookie': 'a=1' }))).toBe(false);
    expect(gardableEnSecours('GET', url('/visite'), ok({ 'cache-control': 'no-store' }))).toBe(false);
  });

  it('nomme les copies durables : une pour les données, deux rendus pour les pages', () => {
    const u = (c) => new URL(`https://nuitlucide.fr${c}`);
    expect(cleDurable(u('/api/musee'), true)).toBe('donnees:/api/musee');
    expect(cleDurable(u('/api/musee'), false)).toBe('donnees:/api/musee');
    expect(cleDurable(u('/'), true)).toBe('texte:/');
    expect(cleDurable(u('/visite?x=1'), false)).toBe('page:/visite?x=1');
  });

  it('sépare la copie texte et la copie navigateur', () => {
    const u = new URL('http://nuitlucide.fr/visite?x=1');
    expect(cleSecours(u, true)).toBe('https://nuitlucide.fr/__secours/texte/visite?x=1');
    expect(cleSecours(u, false)).toBe('https://nuitlucide.fr/__secours/page/visite?x=1');
  });
});
