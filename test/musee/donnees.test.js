// Schéma des collections du musée (src/data/oeuvres.json, salles.json) et leur chargeur.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chargerMusee, compterMots, phrasesDe, verifierMusee, verifierOeuvre } from '../../src/data/musee.js';
import { renderVisite } from '../../src/musee/visite.js';

const brut = (nom) => JSON.parse(readFileSync(new URL(`../../src/data/${nom}`, import.meta.url), 'utf8'));
const oeuvres = brut('oeuvres.json');
const salles = brut('salles.json');
const musee = chargerMusee();

const valide = () => structuredClone(oeuvres.find((o) => o.id === 'film-trou-noir-2036'));
const futur = () => structuredClone(oeuvres.find((o) => !o.racine));
const ids = salles.map((s) => s.id);
const avecRacine = oeuvres.filter((o) => o.racine);
const renderVisitePourFalc = () => renderVisite(musee);

describe('les données du musée', () => {
  it('sont conformes au schéma', () => {
    expect(verifierMusee({ oeuvres, salles })).toEqual([]);
  });

  it('racontent 40 souvenirs du futur, de 2026 à 2046, dont 24 nés d’une réussite réelle', () => {
    expect(oeuvres).toHaveLength(40);
    for (const o of oeuvres) {
      expect(o.type, o.id).toBe('futur');
      expect(o.annee, o.id).toBeGreaterThanOrEqual(2026);
      expect(o.annee, o.id).toBeLessThanOrEqual(2046);
    }
    expect(avecRacine).toHaveLength(24);
  });

  it('donnent à chaque racine réelle une source https, datée, et une année d’avant 2027', () => {
    for (const { id, racine } of avecRacine) {
      expect(racine.source, id).toMatch(/^https:\/\//);
      expect(racine.sourceNom, id).toBeTruthy();
      expect(racine.sourceDate, id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(racine.annee, id).toBeLessThanOrEqual(2026);
    }
  });

  it('gardent dans chaque salle thématique des souvenirs nés d’une racine et d’autres inventés de toutes pièces', () => {
    for (const s of musee.sallesThematiques()) {
      const sortes = new Set(musee.oeuvresDe(s.id).map((o) => Boolean(o.racine)));
      expect(sortes.size, s.id).toBe(2);
      expect(musee.oeuvresDe(s.id), s.id).toHaveLength(8);
    }
  });

  it('gardent ce que le guide cite : la salle Espace, l’entraide et le trou noir', () => {
    expect(musee.salle('espace').nom).toBe('Espace');
    expect(musee.salle('entraide')).not.toBeNull();
    expect(musee.oeuvre('film-trou-noir-2036').racine.titre).toBe('La première image d’un trou noir');
  });

  it('montrent chaque œuvre avec son propre visuel, crédité et décrit, et chaque racine avec le sien', () => {
    for (const o of [...oeuvres, ...avecRacine.map((x) => ({ ...x.racine, id: `${x.id} (racine)` }))]) {
      expect(o.visuel, o.id).toMatch(/^\/assets\//);
      expect(o.credit, o.id).toBeTruthy();
      expect(o.alt, o.id).toBeTruthy();
    }
  });

  it('présentent l’objet de 2046 comme une image générée, jamais comme une photographie', () => {
    for (const o of avecRacine) expect(o.credit, o.id).toBe('Image générée, direction artistique de Nuit Lucide');
  });

  it('ne parlent plus d’un musée qui commence en 2006 ailleurs que dans les racines', () => {
    const sansRacines = JSON.stringify(oeuvres.map(({ racine, ...o }) => o));
    expect(sansRacines).not.toMatch(/2006/);
  });

  it('ont au moins une légendaire, pour le jackpot de la machine', () => {
    expect(oeuvres.some((o) => o.rarete === 'légendaire')).toBe(true);
  });

  it('ont les dix salles de la spec, dans l’ordre de visite', () => {
    expect(musee.salles.map((s) => s.id)).toEqual(['hall', 'sante', 'climat', 'espace', 'savoir', 'entraide', 'nuit-info', 'guide', 'machine', 'labo', 'baie', 'casino']);
  });
});

describe('le chargeur', () => {
  it('trouve une œuvre ou une salle par id, et null sinon', () => {
    expect(musee.oeuvre('tuile-mer-2034').salle).toBe('climat');
    expect(musee.oeuvre('inconnue')).toBeNull();
    expect(musee.salle('nulle-part')).toBeNull();
  });

  it('garde les œuvres d’une salle non modifiables', () => {
    expect(Object.isFrozen(musee.oeuvresDe('espace'))).toBe(true);
  });

  it('refuse des données non conformes', () => {
    const casse = valide();
    delete casse.racine.source;
    expect(() => chargerMusee({ oeuvres: [casse], salles })).toThrow(/racine : source absente/);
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
    const o = { ...valide(), id: 'Mauvais Id', titre: '', type: 'reelle', rarete: 'épique', salle: 'cave', annee: 2012, resume: '', texte: 'trop court', qui: '', inventaire: 'X', visuel: '/x', credit: null };
    const p = verifierOeuvre(o, ids).join('\n');
    for (const attendu of ['id invalide', 'titre manquant', 'type « reelle »', 'rareté « épique »', 'salle « cave »', 'hors de 2026-2046', 'phrase de réveil', 'cartel de 2 mots', '« qui » manquant', 'inventaire invalide', 'visuel sans crédit']) {
      expect(p).toContain(attendu);
    }
  });

  it('exige une racine réelle, sourcée et datée', () => {
    const o = valide();
    o.racine = { ...o.racine, titre: '', annee: 2031, source: 'http://non-chiffre.example', sourceNom: '', sourceDate: '2026-13-45', credit: null };
    const p = verifierOeuvre(o, ids).join('\n');
    for (const attendu of ['racine : titre', 'racine : année 2031', 'non https', 'nom de la source', 'date de consultation', 'racine : visuel sans crédit']) {
      expect(p).toContain(attendu);
    }
    expect(verifierOeuvre({ ...valide(), racine: null }, ids).join()).toContain('racine : source absente');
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

  it('donne à chacune des 40 œuvres sa lecture facile', () => {
    for (const o of oeuvres) expect(phrasesDe(o.falc).length, o.id).toBeGreaterThanOrEqual(2);
    const page = renderVisitePourFalc();
    expect(page.match(/<summary data-i18n="lectureFacile">Lecture facile<\/summary>/g)).toHaveLength(oeuvres.length);
  });

  it('tient la lecture facile en 2 à 4 phrases courtes', () => {
    expect(phrasesDe('Une phrase. Une autre ! Et une question ?')).toEqual(['Une phrase.', 'Une autre !', 'Et une question ?']);
    expect(verifierOeuvre({ ...futur(), falc: 'Une seule phrase.' }, ids).join()).toContain('lecture facile en 1 phrases');
    const longue = `${'mot '.repeat(25).trim()}. Courte.`;
    expect(verifierOeuvre({ ...futur(), falc: longue }, ids).join()).toContain('phrase trop longue');
    expect(verifierOeuvre({ ...futur(), falc: 'Une phrase courte. Une autre phrase courte.' }, ids)).toEqual([]);
  });
});
