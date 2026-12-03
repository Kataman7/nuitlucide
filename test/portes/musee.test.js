import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createLogger } from '../../src/logs/logger.js';
import { chargerMusee, creerMusee, normaliser } from '../../src/mcp/musee.js';
import { dossierTemporaire, musee } from './outils.js';

describe('lecture du musée', () => {
  it('reste debout sans fichiers, et le note au journal', () => {
    const logger = createLogger();
    const vide = chargerMusee({ dossier: dossierTemporaire(), logger });
    expect(vide.oeuvres).toEqual([]);
    expect(vide.salles).toEqual([]);
    expect(vide.visite('espace').oeuvres).toEqual([]);
    expect(logger.list({ component: 'musee' })).toHaveLength(2);
  });

  it('accepte une liste enveloppée, ignore les fiches incomplètes et retrouve les salles oubliées', () => {
    const dossier = dossierTemporaire();
    writeFileSync(path.join(dossier, 'oeuvres.json'), JSON.stringify({ oeuvres: [null, { id: 'x' }, { id: 7, titre: 'Sans détails', annee: '2031', salle: 'reserve', rarete: 'inconnue', source: 'pas une adresse' }, { id: 'y', titre: 'Sans année' }] }));
    writeFileSync(path.join(dossier, 'salles.json'), '{"autre": 1}');
    const m = chargerMusee({ dossier });
    expect(m.oeuvres.map((o) => o.id)).toEqual(['7', 'y']);
    expect(m.oeuvres[0]).toMatchObject({ annee: 2031, type: 'futur', rarete: 'commune', source: null });
    expect(m.oeuvres[1]).toMatchObject({ annee: null, type: 'reelle' });
    expect(m.salles).toEqual([{ id: 'reserve', nom: 'reserve', description: '' }]);
    expect(creerMusee({ salles: [null, { slug: 'hall', titre: 'Hall', resume: 'Entrée' }] }).salles).toEqual([{ id: 'hall', nom: 'Hall', description: 'Entrée' }]);
    expect(creerMusee().oeuvres).toEqual([]);
  });

  it('lit les fiches des fixtures au format de la spec', () => {
    const m = musee();
    expect(m.oeuvres).toHaveLength(7);
    expect(m.oeuvre('image-trou-noir')).toMatchObject({ rarete: 'légendaire', qui: 'Collaboration Event Horizon Telescope' });
    expect(m.oeuvre('philae').qui).toBe('Agence spatiale européenne');
  });
});

describe('fiches pauvres', () => {
  it('dit pourquoi un fichier illisible n’a pas été lu', () => {
    const dossier = dossierTemporaire();
    writeFileSync(path.join(dossier, 'oeuvres.json'), '[{');
    writeFileSync(path.join(dossier, 'salles.json'), '[]');
    const logger = createLogger();
    expect(chargerMusee({ dossier, logger }).oeuvres).toEqual([]);
    const [alerte] = logger.list({ component: 'musee' });
    expect(alerte.message).toMatch(/^oeuvres\.json illisible : .*JSON/);
  });

  it('nomme une salle sans nom par son identifiant', () => {
    expect(creerMusee({ salles: [{ id: 'combles' }] }).salles).toEqual([{ id: 'combles', nom: 'combles', description: '' }]);
  });

  it('range les œuvres sans année en premier, puis par titre', () => {
    const m = creerMusee({
      oeuvres: [
        { id: 'c', titre: 'Zèbre', annee: 2030 },
        { id: 'a', titre: 'Écluse', annee: 2030 },
        { id: 'b', titre: 'Sans date', racine: { titre: 'Fait sans date' } },
      ],
    });
    expect(m.chercher().resultats.map((o) => o.id)).toEqual(['b', 'a', 'c']);
    expect(m.chercher({ texte: 'fait' }).resultats.map((o) => o.id)).toEqual(['b']);
    expect(m.chercher({ texte: 'zèbre écluse' }).resultats.map((o) => o.id)).toEqual(['a', 'c']);
  });

  it('ne devine aucune salle quand la demande ne contient que des mots vides', () => {
    expect(musee().salle('la salle du musée')).toBeNull();
  });
});

describe('recherche', () => {
  const m = musee();

  it('retrouve une œuvre par identifiant, titre exact ou titre partiel sans ambiguïté', () => {
    expect(m.oeuvre('james-webb').titre).toBe('Le télescope James Webb');
    expect(m.oeuvre('le telescope james webb').id).toBe('james-webb');
    expect(m.oeuvre('Webb').id).toBe('james-webb');
    expect(m.oeuvre('la première image d’un trou noir').id).toBe('image-trou-noir');
    expect(m.oeuvre('les')).toBeNull();
    expect(m.oeuvre('')).toBeNull();
    expect(m.oeuvre('zz')).toBeNull();
  });

  it('retrouve une salle par son nom, même abrégé', () => {
    expect(m.salle('Santé').id).toBe('sante');
    expect(m.salle('climat').id).toBe('climat');
    expect(m.salle('la salle de l’espace').id).toBe('espace');
    expect(m.salle('numérique').id).toBe('savoir');
    expect(m.salle('cave')).toBeNull();
  });

  it('cherche par mots, sans accents ni pluriels, et filtre par salle et années', () => {
    expect(normaliser('L’Œuvre d’été !')).toBe('l oeuvre d ete');
    expect(m.chercher({ texte: 'vaccin' }).resultats[0].id).toBe('vaccins-arn');
    expect(m.chercher({ texte: 'montre-moi les trous noirs' }).resultats.map((o) => o.id)).toEqual(['image-trou-noir']);
    expect(m.chercher({ salle: 'espace', depuis: 2030 }).resultats.map((o) => o.id)).toEqual(['jardin-orbital']);
    expect(m.chercher({ jusqua: 2026, limite: 2 })).toMatchObject({ total: 5, resultats: [{ id: 'cartographes-haiti' }, { id: 'philae' }] });
    // Une source vérifiable : la sienne, ou celle de la racine dont le souvenir est né.
    expect(m.chercher({ avecSource: true }).total).toBe(6);
    // Aucun cartel ne contient les deux mots : on rend ceux qui en contiennent un.
    expect(m.chercher({ texte: 'comète tomate' }).total).toBe(2);
    expect(m.chercher({ texte: 'dinosaure' })).toEqual({ total: 0, resultats: [] });
    expect(m.chercher({ salle: 'cave' })).toMatchObject({ total: 0, salleInconnue: true });
    expect(m.chercher().total).toBe(7);
  });

  it('mène à un souvenir par la réussite réelle dont il est né', () => {
    expect(m.chercher({ texte: 'salade' }).resultats.map((o) => o.id)).toEqual(['jardin-orbital']);
    expect(m.oeuvre('jardin-orbital').racine).toMatchObject({ annee: 2015, sourceNom: 'NASA', texte: '' });
    const sansType = creerMusee({ oeuvres: [{ id: 'z', titre: 'Z', annee: 2026, racine: { titre: 'Fait', source: 'non' } }, { id: 'w', titre: 'W', racine: {} }] });
    expect(sansType.oeuvres.map((o) => [o.type, o.racine?.source ?? null])).toEqual([['futur', null], ['reelle', null]]);
  });

  it('compose une visite chronologique, avec une part de futur', () => {
    const espace = m.visite('Espace', 4);
    expect(espace.salle.id).toBe('espace');
    expect(espace.oeuvres.map((o) => o.id)).toEqual(['philae', 'image-trou-noir', 'james-webb', 'jardin-orbital']);
    const mots = m.visite('mer algues', 3);
    expect(mots).toMatchObject({ salle: null, horsTheme: false });
    expect(mots.oeuvres.map((o) => o.id)).toEqual(['forets-sous-marines']);
    const ailleurs = m.visite('dinosaures', 3);
    expect(ailleurs.horsTheme).toBe(true);
    expect(ailleurs.oeuvres).toHaveLength(3);
    expect(ailleurs.oeuvres.map((o) => o.annee)).toEqual([...ailleurs.oeuvres.map((o) => o.annee)].sort((a, b) => a - b));
    expect(ailleurs.oeuvres.some((o) => o.type === 'futur')).toBe(true);
  });
});
