// La mise en page du terminal : largeurs réelles des caractères et champs absents.
import { describe, expect, it } from 'vitest';
import { box, displayWidth, table, WIDTH, wrap } from '../../src/render/terminal.js';

describe('largeur d’affichage', () => {
  it('ne compte ni les accents combinés ni les caractères invisibles des emojis', () => {
    expect(displayWidth('été')).toBe(3);
    expect(displayWidth('❤️')).toBe(2);
    expect(displayWidth('a‍b')).toBe(2);
  });
});

describe('champs absents', () => {
  it('rend une ligne vide pour un texte absent', () => {
    expect(wrap(undefined)).toEqual(['']);
    expect(wrap(null)).toEqual(['']);
  });

  it('ferme un cadre sans titre sur toute la largeur', () => {
    const [haut, ligne, bas] = box('', ['contenu']);
    expect(haut).toBe(`┌${'─'.repeat(WIDTH - 2)}┐`);
    expect(ligne).toContain('contenu');
    expect(displayWidth(bas)).toBe(WIDTH);
  });

  it('laisse vide la case d’une valeur manquante, sans écrire « undefined »', () => {
    const colonnes = [{ key: 'titre', label: 'Titre' }, { key: 'annee', label: 'Année' }];
    const lignes = table([{ titre: 'Sans date' }, { titre: 'Datée', annee: 2031 }, { titre: null, annee: 2040 }], colonnes);
    expect(lignes.join('\n')).not.toMatch(/undefined|null/);
    expect(lignes[2]).toBe('Sans date │');
    expect(lignes[4]).toBe('          │ 2040');
  });
});
