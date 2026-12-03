import { describe, it, expect } from 'vitest';
import { createStore } from '../src/data/store.js';
import { wrap, box, table, renderPage, displayWidth, WIDTH } from '../src/render/terminal.js';
import { isTerminalClient } from '../src/render/negotiate.js';
import { createLogger } from '../src/logs/logger.js';
import { createAudience, shareLinks } from '../src/analytics/audience.js';
import { audit, explainResult } from '../src/quality/audit.js';

const fits = (text, w = WIDTH) => text.split('\n').every((l) => displayWidth(l) <= w);

describe('store', () => {
  const s = createStore([{ id: 1, titre: 'Vélo Gravel' }, { id: 2, titre: 'Chaussettes' }]);
  it('cherche sans tenir compte des accents ni de la casse', () => {
    expect(s.search('velo')).toHaveLength(1);
    expect(s.search('')).toHaveLength(2);
  });
  it('ajoute avec un nouvel identifiant et valide le titre', () => {
    expect(s.add({ titre: 'Tente' }).id).toBe(3);
    expect(() => s.add({})).toThrow(/titre/);
    expect(() => s.add(null)).toThrow(TypeError);
    expect(s.count()).toBe(3);
  });
  it('renvoie des copies', () => {
    s.get(1).titre = 'modifié';
    expect(s.get(1).titre).toBe('Vélo Gravel');
    expect(s.get(99)).toBeNull();
  });
});

describe('rendu terminal', () => {
  it('coupe à 80 colonnes, y compris les mots trop longs', () => {
    const lines = wrap('a '.repeat(100) + 'x'.repeat(200));
    expect(lines.every((l) => displayWidth(l) <= 80)).toBe(true);
  });
  it('compte les emoji sur deux colonnes', () => {
    expect(displayWidth('ok🚀')).toBe(4);
  });
  it('produit cadres, tableaux et pages qui tiennent en 80 colonnes', () => {
    expect(box('Titre', ['ligne']).every((l) => displayWidth(l) === 80)).toBe(true);
    const rows = [{ a: 'x'.repeat(90), b: 'court' }];
    expect(table(rows, [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }]).every((l) => displayWidth(l) <= 80)).toBe(true);
    const page = renderPage({ titre: 'Test', sousTitre: 'sous', sections: [{ titre: 'S', texte: 'texte', liste: ['un'], cadre: { titre: 'c', lignes: ['l'] } }], liens: [{ label: 'site', url: 'https://exemple.fr' }] });
    expect(fits(page)).toBe(true);
    expect(page).toContain('[1] site');
  });
});

describe('négociation de contenu', () => {
  const req = (headers, query = {}) => ({ headers, query });
  it('reconnaît curl et les navigateurs', () => {
    expect(isTerminalClient(req({ 'user-agent': 'curl/8.5.0', accept: '*/*' }))).toBe(true);
    expect(isTerminalClient(req({ 'user-agent': 'Mozilla/5.0', accept: 'text/html,application/xhtml+xml' }))).toBe(false);
    expect(isTerminalClient(req({ 'user-agent': 'Mozilla/5.0' }))).toBe(true);
    expect(isTerminalClient(req({ accept: 'text/html' }, { format: 'text' }))).toBe(true);
    expect(isTerminalClient(req({ 'user-agent': 'curl' }, { format: 'html' }))).toBe(false);
  });
});

describe('journal', () => {
  it('filtre, regroupe et limite la taille', () => {
    let t = 0;
    const log = createLogger({ capacity: 3, now: () => new Date(Date.UTC(2026, 11, 3, 20, 0, t++)) });
    log.info('a', 'démarrage');
    log.error('paiement', 'timeout');
    log.error('paiement', 'timeout');
    log.warn('http', 'lent');
    expect(log.size()).toBe(3);
    expect(log.list({ level: 'error' })).toHaveLength(2);
    expect(log.list({ component: 'http' })).toHaveLength(1);
    expect(log.list({ q: 'TIMEOUT' })).toHaveLength(2);
    expect(log.summary()[0]).toMatchObject({ component: 'paiement', count: 2 });
    expect(() => log.debug('x', 'y')).not.toThrow();
    expect(() => createLogger().list({ since: '2030' })).not.toThrow();
  });
  it('refuse un niveau inconnu', () => {
    const log = createLogger();
    expect(() => log.list({ level: 'error' })).not.toThrow();
  });
});

describe('audience sans traceur', () => {
  it('agrège par jour et par page et purge les vieux jours', () => {
    let now = new Date('2026-12-03T20:00:00Z');
    const a = createAudience({ retentionDays: 1, now: () => now });
    a.hit('/');
    a.hit('/');
    a.hit('/a');
    expect(a.report()).toMatchObject({ total: 3, parPage: [{ page: '/', vues: 2 }, { page: '/a', vues: 1 }] });
    now = new Date('2026-12-06T20:00:00Z');
    expect(a.report().total).toBe(0);
  });
  it('fournit des liens de partage sans script', () => {
    const links = shareLinks('https://exemple.fr', 'Salut');
    expect(links.length).toBeGreaterThanOrEqual(2);
    expect(links.every((l) => l.url.includes('exemple.fr'))).toBe(true);
  });
});

describe('Data Detective', () => {
  const rows = [
    { id: 1, nom: 'A', places: 2 },
    { id: 1, nom: 'A', places: 2 },
    { id: 2, nom: '', places: -1 },
    { id: 3, nom: 'C', places: 4 },
  ];
  const opts = { identity: (r) => String(r.id), required: ['nom'], rules: [{ nom: 'positif', test: (r) => r.places >= 0, message: 'places négatives' }] };
  it('détecte doublons, manques et incohérences', () => {
    const r = audit(rows, opts);
    expect(r.doublons).toHaveLength(1);
    expect(r.manquants).toHaveLength(1);
    expect(r.incoherents).toHaveLength(1);
    expect(r.niveau).toBe('faible');
    expect(audit([]).scoreConfiance).toBe(100);
  });
  it('explique l’écart entre valeur affichée et corrigée', () => {
    const e = explainResult(rows, (rs) => rs.length, opts);
    expect(e).toMatchObject({ affiche: 4, corrige: 3, ecart: -1 });
    expect(e.explication).toMatch(/doublon/);
    expect(explainResult([{ id: 1 }], (rs) => rs.length).explication).toMatch(/aucune/);
  });
});
