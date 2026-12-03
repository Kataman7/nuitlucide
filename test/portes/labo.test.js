// Labo Data Detective : le résultat, les cas rejoués sur les vraies données, les décisions gardées.
import { writeFileSync } from 'node:fs';
import express from 'express';
import path from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createLogger } from '../../src/logs/logger.js';
import { cas, controles, facteur, fr, lireEditions, resultat } from '../../src/labo/calcul.js';
import { creerDecisions, nettoyerMotif } from '../../src/labo/decisions.js';
import { routeurLabo } from '../../src/labo/routes.js';
import { dossierTemporaire } from './dossier.js';

const editions = lireEditions();
// Les espaces fines de l'écriture française deviennent des espaces simples pour les comparaisons.
const plat = (s) => String(s).replace(/\s/g, ' ');
const mesures = (c) => c.mesures.map((m) => [plat(m.avant), plat(m.apres)]);
const trouver = (id) => cas(editions).find((c) => c.id === id);

function labo(options = {}) {
  const fichier = path.join(dossierTemporaire(), 'decisions.json');
  const logger = createLogger();
  const decisions = creerDecisions({ fichier, logger, ...options });
  const app = express();
  app.use(routeurLabo({ logger, editions, decisions, site: 'https://musee.test' }));
  return { app, fichier, logger, decisions };
}

describe('le résultat', () => {
  it('se recalcule depuis les données : ×30,6 entre 2007 et 2025', () => {
    const r = resultat(editions);
    expect(plat(r.phrase)).toBe('La Nuit de l’Info a été multipliée par 30,6 en participants depuis 2007.');
    expect(plat(r.multiplication.calcul)).toBe('6 177 participants (2025) ÷ 202 (2007)');
    expect(r.multiplication.valeur).toBe(30.6);
    expect(r.moyenne.valeur).toBe(2931);
    expect(r.sources.map((s) => s.url)).toEqual(['https://www.nuitdelinfo.com/archives/2007', 'https://www.nuitdelinfo.com/archives/2025']);
    expect(facteur(2)).toBe('×2,0');
    expect(fr(null)).toBe('inconnu');
  });

  it('se tait quand les données manquent', () => {
    const logger = createLogger();
    expect(lireEditions(path.join(dossierTemporaire(), 'absent.json'), logger)).toEqual([]);
    expect(logger.list({ component: 'labo' })).toHaveLength(1);
    expect(resultat([])).toBeNull();
    expect(cas([{ annee: 2007, close: true, participants: 202 }])).toEqual([]);
  });

  it('ne lit rien dans un fichier qui n’est pas une liste, et dit pourquoi un fichier est illisible', () => {
    const dossier = dossierTemporaire();
    const fichier = path.join(dossier, 'editions.json');
    writeFileSync(fichier, '{"annee": 2007}');
    expect(lireEditions(fichier)).toEqual([]);
    writeFileSync(fichier, '[{');
    const logger = createLogger();
    expect(lireEditions(fichier, logger)).toEqual([]);
    expect(logger.list({ component: 'labo' })[0].message).toMatch(/^Éditions illisibles : .*JSON/);
  });
});

describe('les incohérences rejouées', () => {
  it('trouve quatre cas dans les archives, chacun sourcé', () => {
    const liste = cas(editions);
    expect(liste.map((c) => c.id)).toEqual(['en-cours-2026', 'chute-2020', 'detail-2023', 'manque-2009']);
    for (const c of liste) {
      expect(c.sources.every((s) => s.startsWith('https://www.nuitdelinfo.com/'))).toBe(true);
      expect(['accepter', 'verifier']).toContain(c.conseil.choix);
    }
  });

  it('édition en cours comptée : ×25,1 au lieu de ×30,6', () => {
    const c = trouver('en-cours-2026');
    expect(mesures(c)).toEqual([['×25,1', '×30,6'], ['3 038', '2 931']]);
    expect(plat(c.constat)).toContain('5 076 participants');
  });

  it('2020 : la moyenne bouge, la multiplication non', () => {
    const c = trouver('chute-2020');
    expect(mesures(c)).toEqual([['2 931', '3 021'], ['×30,6', '×30,6']]);
    expect(c.constat).toContain('69 % de moins');
    expect(c.constat).toContain('Confinés');
  });

  it('2023 : le détail par hub dépasse le total annoncé de 367 participants', () => {
    const c = trouver('detail-2023');
    expect(mesures(c)[0]).toEqual(['5 213', '5 580']);
    expect(plat(c.constat)).toContain('367 de plus');
    expect(c.conseil.choix).toBe('verifier');
  });

  it('2009 : les sites manquants se retrouvent dans le tableau de la page', () => {
    const c = trouver('manque-2009');
    expect(mesures(c)[0]).toEqual(['inconnu', '15']);
    expect(mesures(c)[2]).toEqual(['×30,6', '×30,6']);
  });

  it('décrit aussi un écart en moins et une année atypique sans contexte', () => {
    const jeu = [
      { annee: 2001, close: true, participants: 1000, equipes: 10, source: 'https://x/1', detailSites: { sites: 2, participants: 900, equipes: 9 }, sites: 2, defis: 1 },
      { annee: 2002, close: true, participants: 100, equipes: 2, source: 'https://x/2', sites: 1, defis: null },
      { annee: 2003, close: false, releveEnCours: { participants: 50 }, source: 'https://x/3' },
      { annee: 2004, close: false, source: 'https://x/4' },
    ];
    const liste = cas(jeu);
    expect(liste.map((c) => c.id)).toEqual(['en-cours-2003', 'chute-2002', 'detail-2001']);
    expect(liste[0].constat).toContain('pendant la Nuit');
    expect(plat(liste[2].constat)).toContain('100 de moins');
    const lignes = controles(jeu);
    expect(lignes[1].notes).toEqual(['défis non renseignés']);
    expect(lignes[2]).toMatchObject({ participants: 50, equipes: null, close: false, notes: ['édition en cours'], cas: 'en-cours-2003' });
    expect(lignes[3].participants).toBeNull();
  });

  it('cite la page des statistiques à côté de l’archive quand elle existe', () => {
    const jeu = [
      { annee: 2001, close: true, participants: 100, equipes: 4, source: 'https://x/1', statistiques: 'https://x/stats', sites: null, detailSites: { sites: 3, participants: 100, equipes: 4 } },
      { annee: 2002, close: true, participants: 120, equipes: 5, source: 'https://x/2', sites: 4 },
    ];
    expect(cas(jeu).find((c) => c.id === 'manque-2001').sources).toEqual(['https://x/1', 'https://x/stats']);
  });

  it('signale ligne par ligne dans le tableau des données', () => {
    const lignes = controles(editions);
    expect(lignes).toHaveLength(20);
    expect(lignes.find((l) => l.annee === 2014).notes.map(plat)).toEqual(['détail : 336 équipes']);
    expect(lignes.find((l) => l.annee === 2025).notes).toEqual([]);
  });
});

describe('la décision et son motif', () => {
  it('nettoie le motif et refuse le vide, le trop long et les liens', () => {
    expect(nettoyerMotif('  La page\n\u0007 le confirme  ').texte).toBe('La page le confirme');
    for (const mauvais of [undefined, 42, 'a', 'x'.repeat(281), 'voir https://spam.example', 'www.spam.example']) {
      expect(nettoyerMotif(mauvais).erreur).toBeTruthy();
    }
  });

  it('garde la décision, même après un redémarrage, et borne le journal', () => {
    let t = Date.parse('2026-12-03T21:00:00Z');
    const fichier = path.join(dossierTemporaire(), 'decisions.json');
    const d = creerDecisions({ fichier, maintenant: () => t, gardees: 2, parVisiteur: 3 });
    const c = trouver('en-cours-2026');
    const un = d.ajouter({ cas: c, choix: 'accepter', motif: 'Chiffre provisoire.' }, 'v');
    expect(un.decision).toMatchObject({ numero: 1, libelle: 'Correction acceptée', quand: '2026-12-03T21:00:00.000Z' });
    expect(plat(un.decision.retenu)).toBe('Multiplication des participants depuis 2007 : ×30,6');
    t += 1;
    const deux = d.ajouter({ cas: trouver('detail-2023'), choix: 'verifier', motif: 'On ne sait pas.' }, 'v');
    expect(plat(deux.decision.retenu)).toBe('Participants en 2023 : 5 213 (à vérifier)');
    d.ajouter({ cas: c, choix: 'verifier', motif: 'Je préfère attendre.' }, 'v');
    expect(d.ajouter({ cas: c, choix: 'accepter', motif: 'Encore.' }, 'v').statut).toBe(429);
    const relu = creerDecisions({ fichier });
    expect(relu.liste().map((x) => x.numero)).toEqual([3, 2]);
    expect(relu.liste({ cas: 'detail-2023' })).toHaveLength(1);
    expect(relu.ajouter({ cas: c, choix: 'accepter', motif: 'Suite.' }).decision.numero).toBe(4);
  });
});

describe('routes du labo', () => {
  it('donne le résultat, la règle, les données et les cas', async () => {
    const { app } = labo();
    const r = await request(app).get('/api/labo');
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body.resultat.multiplication.texte).toBe('×30,6');
    expect(r.body.cas).toHaveLength(4);
    expect(r.body.editions).toHaveLength(20);
    expect(r.body.decisions).toEqual([]);
  });

  it('enregistre une décision et la rend consultable', async () => {
    const { app, logger } = labo();
    const r = await request(app).post('/api/labo/decisions').send({ cas: 'chute-2020', choix: 'verifier', motif: 'Année vraie mais à part.' });
    expect(r.status).toBe(201);
    expect(r.body.decision.numero).toBe(1);
    const journal = await request(app).get('/api/labo/decisions?cas=chute-2020');
    expect(journal.body).toMatchObject({ persistant: true, decisions: [{ motif: 'Année vraie mais à part.', libelle: 'Laissée à vérifier' }] });
    expect((await request(app).get('/api/labo/decisions?cas=a&cas=b')).body.decisions).toHaveLength(1);
    expect(logger.list({ component: 'labo' })).toHaveLength(1);
  });

  it('refuse un cas inconnu, un choix ou un motif invalides', async () => {
    const { app } = labo();
    const envoyer = (corps) => request(app).post('/api/labo/decisions').send(corps);
    expect((await envoyer({ cas: 'rien', choix: 'accepter', motif: 'motif' })).status).toBe(404);
    expect((await request(app).post('/api/labo/decisions')).status).toBe(404);
    expect((await envoyer({ cas: 'chute-2020', choix: 'effacer', motif: 'motif' })).status).toBe(400);
    expect((await envoyer({ cas: 'chute-2020', choix: '__proto__', motif: 'motif' })).status).toBe(400);
    expect((await envoyer({ cas: 'chute-2020', choix: 'accepter', motif: '' })).status).toBe(400);
  });

  it('se lit aussi dans un terminal, en 80 colonnes', async () => {
    const { app, decisions } = labo();
    const vide = await request(app).get('/labo').set('User-Agent', 'curl/8.5.0');
    expect(vide.text).toContain('Aucune pour le moment.');
    decisions.ajouter({ cas: trouver('manque-2009'), choix: 'accepter', motif: 'La somme retombe juste.' });
    const t = await request(app).get('/labo/').set('User-Agent', 'curl/8.5.0');
    expect(t.headers['content-type']).toMatch(/text\/plain/);
    expect(t.text).toContain('LE LABO DE VÉRIFICATION');
    expect(plat(t.text.replace(/\s+/g, ' '))).toContain('La somme retombe juste.');
    expect(t.text.split('\n').every((l) => [...l].length <= 80)).toBe(true);
    // Le navigateur, lui, reçoit la page statique (absente de cette application d'essai).
    expect((await request(app).get('/labo').set('Accept', 'text/html')).status).toBe(404);
    const sansDonnees = express();
    sansDonnees.use(routeurLabo({ editions: [], decisions }));
    expect((await request(sansDonnees).get('/labo').set('User-Agent', 'curl/8.5.0')).status).toBe(404);
  });
});
