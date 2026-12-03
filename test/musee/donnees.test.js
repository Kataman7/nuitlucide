// Schéma des collections du musée (src/data/oeuvres.json, salles.json) et leur chargeur.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chargerMusee, compterMots, verifierMusee, verifierOeuvre } from '../../src/data/musee.js';

const brut = (nom) => JSON.parse(readFileSync(new URL(`../../src/data/${nom}`, import.meta.url), 'utf8'));
const oeuvres = brut('oeuvres.json');
const salles = brut('salles.json');
const musee = chargerMusee();

const valide = () => structuredClone(oeuvres.find((o) => o.id === 'trou-noir-2019'));
const futur = () => structuredClone(oeuvres.find((o) => o.type === 'futur'));
const ids = salles.map((s) => s.id);

describe('les données du musée', () => {
  it('sont conformes au schéma', () => {
    expect(verifierMusee({ oeuvres, salles })).toEqual([]);
  });

  it('donnent une source https et une date de consultation à chaque œuvre réelle', () => {
    for (const o of oeuvres.filter((x) => x.type === 'reelle')) {
      expect(o.source, o.id).toMatch(/^https:\/\//);
      expect(o.sourceDate, o.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(o.annee).toBeGreaterThanOrEqual(2006);
      expect(o.annee).toBeLessThanOrEqual(2026);
    }
  });

  it('ont des œuvres réelles et des souvenirs du futur dans chaque salle thématique', () => {
    for (const s of musee.sallesThematiques()) {
      const types = new Set(musee.oeuvresDe(s.id).map((o) => o.type));
      expect([...types].sort(), s.id).toEqual(['futur', 'reelle']);
    }
  });

  it('gardent ce que le guide cite : la salle Espace, l’entraide et le trou noir', () => {
    expect(musee.salle('espace').nom).toBe('Espace');
    expect(musee.salle('entraide')).not.toBeNull();
    expect(musee.oeuvre('trou-noir-2019').titre).toBe('La première image d’un trou noir');
  });

  it('exposent 40 œuvres : 24 réelles de 2006 à 2026 et 16 souvenirs du futur', () => {
    expect(oeuvres).toHaveLength(40);
    expect(oeuvres.filter((o) => o.type === 'reelle')).toHaveLength(24);
    expect(oeuvres.filter((o) => o.type === 'futur')).toHaveLength(16);
  });

  it('montrent chaque œuvre avec un visuel crédité et décrit', () => {
    for (const o of oeuvres) {
      expect(o.visuel, o.id).toMatch(/^\/assets\//);
      expect(o.credit, o.id).toBeTruthy();
      expect(o.alt, o.id).toBeTruthy();
    }
  });

  it('ont au moins une légendaire, pour le jackpot de la machine', () => {
    expect(oeuvres.some((o) => o.rarete === 'légendaire')).toBe(true);
  });

  it('ont les dix salles de la spec, dans l’ordre de visite, plus la grande galerie de la 3D', () => {
    const salles = musee.salles.filter((s) => s.type !== 'couloir').map((s) => s.id);
    expect(salles).toEqual(['hall', 'sante', 'climat', 'espace', 'savoir', 'entraide', 'nuit-info', 'guide', 'machine', 'labo']);
    expect(musee.salles.filter((s) => s.type === 'couloir').map((s) => s.id)).toEqual(['galerie']);
  });
});

describe('le chargeur', () => {
  it('trouve une œuvre ou une salle par id, et null sinon', () => {
    expect(musee.oeuvre('tuile-mer-2034').salle).toBe('climat');
    expect(musee.oeuvre('inconnue')).toBeNull();
    expect(musee.salle('nulle-part')).toBeNull();
  });

  it('refuse des données non conformes', () => {
    const casse = valide();
    delete casse.source;
    expect(() => chargerMusee({ oeuvres: [casse], salles })).toThrow(/source absente/);
  });
});

describe('la vérification d’une œuvre', () => {
  it('compte les mots sans la ponctuation isolée', () => {
    expect(compterMots('Un deux : trois « quatre » cinq.')).toBe(5);
    expect(compterMots(undefined)).toBe(0);
  });

  it('accepte une œuvre conforme', () => {
    expect(verifierOeuvre(valide(), ids)).toEqual([]);
    expect(verifierOeuvre(futur(), ids)).toEqual([]);
  });

  it('signale chaque défaut', () => {
    const o = { ...valide(), id: 'Mauvais Id', titre: '', type: 'autre', rarete: 'épique', salle: 'cave', annee: 2050, resume: '', texte: 'trop court', qui: '', inventaire: 'X', sourceNom: '', sourceDate: 'hier', visuel: '/x', credit: null };
    const p = verifierOeuvre(o, ids).join('\n');
    for (const attendu of ['id invalide', 'titre manquant', 'type « autre »', 'rareté « épique »', 'salle « cave »', 'hors de 0-0', 'phrase de réveil', 'cartel de 2 mots', '« qui » manquant', 'inventaire invalide', 'visuel sans crédit']) {
      expect(p).toContain(attendu);
    }
  });

  it('exige les champs de source d’une œuvre réelle', () => {
    const o = { ...valide(), source: 'http://non-chiffre.example', sourceNom: '', sourceDate: '2026-13-45' };
    const p = verifierOeuvre(o, ids).join('\n');
    expect(p).toContain('non https');
    expect(p).toContain('nom de la source');
    expect(p).toContain('date de consultation');
  });

  it('borne les souvenirs du futur entre 2026 et 2046', () => {
    expect(verifierOeuvre({ ...futur(), annee: 2050 }, ids).join()).toContain('hors de 2026-2046');
  });

  it('détecte les doublons et les salles incomplètes', () => {
    const p = verifierMusee({ oeuvres: [valide(), valide()], salles: [...salles, { id: 'hall', type: 'grotte' }] }).join('\n');
    expect(p).toContain('même id');
    expect(p).toContain('même numéro');
    expect(p).toContain('incomplète');
    expect(p).toContain('type « grotte »');
    expect(p).toContain('deux salles');
  });

  it('résiste à une œuvre vide', () => {
    expect(verifierOeuvre({}, ids).length).toBeGreaterThan(5);
  });
});
