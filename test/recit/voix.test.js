// Le manifeste des voix du musée (src/data/voix.json) : chaque son a un déclencheur qui
// existe, le texte exact pour les sous-titres, une adresse versionnée sur medias.nuitlucide.fr,
// une durée et un volume. Les œuvres réelles ne disent que des nombres de leur fiche.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const racine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const lire = (f) => JSON.parse(readFileSync(path.join(racine, 'src', 'data', f), 'utf8'));
const voix = lire('voix.json');
const oeuvres = lire('oeuvres.json');
const salles = lire('salles.json');
const listeOeuvres = Array.isArray(oeuvres) ? oeuvres : oeuvres.oeuvres;
const listeSalles = Array.isArray(salles) ? salles : salles.salles;

const TYPES = new Set(['evenement', 'salle', 'oeuvre', 'endormie', 'radio', 'secret', 'ambiance', 'effet', 'croupier', 'assise', 'evenement-monde', 'borne', 'audiodescription']);
// Baie d'observation et borne des souvenirs du futur (station orbitale) : clés attendues par le monde.
const CLES_MONDE = { assise: new Set(['baie', 'galerie']), 'evenement-monde': new Set(['aurore', 'vaisseau']), borne: new Set(['souvenir-futur', 'souvenir-futur-merci']) };
const EVENEMENTS = new Set(['entree-avec-son', 'premiers-pas', 'relance', 'dix-reveils', 'tous-reveilles', 'hasard', 'code-1639', 'final-1639', 'reveil-commun', 'erreur-404']);
const SECRETS = new Set(['luciole', 'cuvette-2020', 'mule-qrx16', 'ch2019', 'troll-discord']);
const EFFETS = new Set(['lampe-allumer', 'lampe-eteindre', 'pas', 'reveil']);
const SANS_TEXTE = new Set(['ambiance', 'effet']);

const idsOeuvres = new Set(listeOeuvres.map((o) => o.id));
const idsSalles = new Set(listeSalles.map((s) => s.id));
const nombres = (t) => (String(t).match(/\d+/g) ?? []);

describe('manifeste des voix', () => {
  it('décrit ses personnages et le crédit à afficher', () => {
    expect(voix.version).toBe(1);
    expect(voix.credit).toMatch(/générées/);
    for (const p of Object.values(voix.personnages)) {
      expect(p.nom.length).toBeGreaterThan(3);
      expect(p.volume).toBeGreaterThan(0);
      expect(p.volume).toBeLessThanOrEqual(1);
    }
  });

  it('donne à chaque son un identifiant unique, une adresse versionnée, une durée et un volume', () => {
    expect(voix.sons.length).toBeGreaterThan(0);
    const ids = new Set();
    for (const s of voix.sons) {
      expect(s.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(ids.has(s.id), s.id).toBe(false);
      ids.add(s.id);
      expect(s.url, s.id).toMatch(new RegExp(`^https://medias\\.nuitlucide\\.fr/audio/(croupier/)?${s.id}\\.[0-9a-f]{10}\\.mp3$`));
      expect(s.duree, s.id).toBeGreaterThan(0.1);
      expect(s.duree, s.id).toBeLessThanOrEqual(90);
      expect(s.volume, s.id).toBeGreaterThan(0);
      expect(s.volume, s.id).toBeLessThanOrEqual(1);
      expect(typeof s.spatial).toBe('boolean');
      expect(typeof s.boucle).toBe('boolean');
      expect(voix.personnages[s.personnage], s.id).toBeDefined();
    }
  });

  it('a un texte de sous-titres pour chaque voix, et aucun pour les nappes et les bruitages', () => {
    for (const s of voix.sons) {
      if (SANS_TEXTE.has(s.declencheur.type)) expect(s.texte, s.id).toBeNull();
      else expect(s.texte.trim().length, s.id).toBeGreaterThan(5);
    }
  });

  it('ne se déclenche que sur des salles, œuvres, secrets et événements qui existent', () => {
    for (const { id, declencheur: d } of voix.sons) {
      expect(TYPES.has(d.type), id).toBe(true);
      if (d.type === 'salle' || d.type === 'ambiance') expect(idsSalles.has(d.cle), id).toBe(true);
      if (d.type === 'oeuvre' || d.type === 'audiodescription') expect(idsOeuvres.has(d.cle), id).toBe(true);
      if (d.type === 'evenement') expect(EVENEMENTS.has(d.cle), id).toBe(true);
      if (d.type === 'secret') expect(SECRETS.has(d.cle), id).toBe(true);
      if (d.type === 'effet') expect(EFFETS.has(d.cle), id).toBe(true);
      if (CLES_MONDE[d.type]) expect(CLES_MONDE[d.type].has(d.cle), id).toBe(true);
      if (d.type === 'croupier') expect(d.cle, id).toMatch(/^[a-z-]+$/);
    }
  });

  it('fait parler chaque œuvre une seule fois, depuis sa place', () => {
    const parOeuvre = voix.sons.filter((s) => s.declencheur.type === 'oeuvre');
    expect(new Set(parOeuvre.map((s) => s.declencheur.cle)).size).toBe(parOeuvre.length);
    for (const s of parOeuvre) expect(s.spatial, s.id).toBe(true);
  });

  it('décrit à l’oreille chaque œuvre, une seule fois, en rappelant qu’elle vient du futur', () => {
    const pistes = voix.sons.filter((s) => s.declencheur.type === 'audiodescription');
    expect(new Set(pistes.map((s) => s.declencheur.cle)).size).toBe(pistes.length);
    for (const s of pistes) {
      const o = listeOeuvres.find((x) => x.id === s.declencheur.cle);
      expect(s.texte.startsWith(o.titre.replace(/\s*\.$/, '')), s.id).toBe(true);
      expect(s.texte, s.id).toMatch(/souvenir du futur/);
    }
  });

  it('présente chaque souvenir du futur comme tel', () => {
    for (const s of voix.sons.filter((x) => x.declencheur.type === 'oeuvre')) {
      const o = listeOeuvres.find((x) => x.id === s.declencheur.cle);
      if (o.type === 'futur') expect(s.texte, s.id).toMatch(/souvenir du futur/);
    }
  });

  it('ne fait dire à une œuvre que des nombres de sa fiche ou de sa racine', () => {
    const champs = (f) => (f ? [f.titre, f.resume, f.texte, f.date, f.annee, f.qui, f.lieu] : []);
    for (const s of voix.sons.filter((x) => x.declencheur.type === 'oeuvre')) {
      const o = listeOeuvres.find((x) => x.id === s.declencheur.cle);
      const fiche = new Set(nombres([...champs(o), ...champs(o.racine)].join(' ')));
      for (const n of nombres(s.texte)) expect(fiche.has(n), `${s.id} dit ${n}`).toBe(true);
    }
  });

  it('fait évoquer à chaque œuvre née d’une réussite réelle sa racine', () => {
    for (const s of voix.sons.filter((x) => x.declencheur.type === 'oeuvre')) {
      const o = listeOeuvres.find((x) => x.id === s.declencheur.cle);
      if (o.racine) expect(s.texte, s.id).toMatch(/\b(né|descend)/);
    }
  });
});
