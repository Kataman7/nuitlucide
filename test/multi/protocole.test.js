import { describe, expect, it } from 'vitest';
import { BORNES, EMOTES, NOMS, TAILLE_MAX, emoteValide, lireMessage, lirePosition, numeroLibre, oeuvreValide, tirerNom } from '../../www/musee/multi/protocole.js';

describe('protocole du musée partagé', () => {
  it('borne et arrondit une position, refuse l’absurde', () => {
    expect(lirePosition([1.23456, 1.62, -4.5678, 1.23456, 0.1234, 1])).toEqual([1.23, 1.62, -4.57, 1.235, 0.123, 1]);
    expect(lirePosition([0, 1.6, 0, 7, -3, 0])).toEqual([0, 1.6, 0, 0.717, -BORNES.tangage, 0]);
    expect(lirePosition([0, 1.6, 0, 0, 0, 'oui'])[5]).toBe(1);
    expect(lirePosition([201, 1.6, 0, 0, 0, 0])).toBeNull();
    expect(lirePosition([0, 25, 0, 0, 0, 0])).toBeNull();
    expect(lirePosition([0, Number.NaN, 0, 0, 0, 0])).toBeNull();
    expect(lirePosition([0, '1', 0, 0, 0, 0])).toBeNull();
    expect(lirePosition([0, 1, 0])).toBeNull();
    expect(lirePosition('0,1,0')).toBeNull();
  });

  it('n’accepte que les emotes et identifiants d’œuvre prévus', () => {
    for (const e of EMOTES) expect(emoteValide(e)).toBe(true);
    expect(emoteValide('insulte')).toBe(false);
    expect(emoteValide(3)).toBe(false);
    expect(oeuvreValide('trou-noir')).toBe(true);
    expect(oeuvreValide(null)).toBe(true);
    expect(oeuvreValide('<script>')).toBe(false);
    expect(oeuvreValide('a'.repeat(41))).toBe(false);
  });

  it('lit un message JSON objet avec un type, rien d’autre', () => {
    expect(lireMessage('{"t":"p","v":[]}')).toEqual({ t: 'p', v: [] });
    expect(lireMessage(new TextEncoder().encode('{"t":"e","e":"salut"}'))).toEqual({ t: 'e', e: 'salut' });
    expect(lireMessage('[1,2]')).toBeNull();
    expect(lireMessage('null')).toBeNull();
    expect(lireMessage('{"v":1}')).toBeNull();
    expect(lireMessage('pas du json')).toBeNull();
    expect(lireMessage(`{"t":"p","x":"${'a'.repeat(TAILLE_MAX)}"}`)).toBeNull();
  });

  it('donne le plus petit numéro libre et un nom libre de la liste', () => {
    expect(numeroLibre(new Set([1, 2, 4]))).toBe(3);
    expect(numeroLibre(new Set([1, 2]), 2)).toBe(0);
    expect(tirerNom(new Set(), () => 0)).toBe(NOMS[0]);
    expect(tirerNom(new Set([NOMS[0]]), () => 0)).toBe(NOMS[1]);
    expect(NOMS).toContain(tirerNom(new Set(NOMS), () => 5));
    expect(new Set(NOMS).size).toBe(NOMS.length);
  });
});
