// @vitest-environment happy-dom
// La page « Sobriété » (GreenSkill) : le poids mesuré d'une visite, les gains de la nuit avec
// leur preuve, ce qu'il reste à gagner et la méthode. Liens internes vers des pages qui existent,
// ancres du README réelles, commande de mesure qui cite les options de l'outil.
import { describe, expect, it } from 'vitest';
import { lireArguments } from '../../greenskill/skills/greenskill-mesurer/scripts/mesurer.mjs';
import { analyser, lire, verifierAncresReadme, verifierEntete, verifierLiensInternes, verifierSobre } from './pages.js';

const html = lire('www', 'sobriete.html');

const doc = analyser(html);

describe('page « Sobriété »', () => {
  it('est en français, titrée, avec un lien d’évitement', () => {
    verifierEntete(doc, 'Sobriété · Nuit Lucide', expect);
  });

  it('donne le poids mesuré de chaque page, à la première visite et à la suivante', () => {
    const lignes = [...doc.querySelectorAll('.sobriete-poids tbody tr')];
    expect(lignes).toHaveLength(4);
    for (const l of lignes) {
      const [premiere, suivante] = [...l.querySelectorAll('td')].map((c) => c.textContent);
      expect(premiere).toMatch(/\d+ Ko, \d+ fichiers/);
      expect(suivante).toMatch(/\d+ Ko/);
    }
    expect(doc.querySelector('.sobriete-poids caption').textContent.length).toBeGreaterThan(20);
    expect(html).toMatch(/3 décembre 2026/);
  });

  it('présente chaque gain avec un chiffre et sa preuve', () => {
    const gains = [...doc.querySelectorAll('.sobriete-gains > li')];
    expect(gains.length).toBeGreaterThanOrEqual(5);
    for (const g of gains) {
      expect(g.querySelector('h3')).not.toBeNull();
      expect(g.querySelector('.sobriete-chiffre').textContent).toMatch(/\d/);
      expect(g.querySelector('.sobriete-preuve').textContent).toMatch(/^Preuve/);
    }
  });

  it('dit ce qu’il reste à gagner, et comment refaire la mesure', () => {
    expect(doc.getElementById('reste')).not.toBeNull();
    const commande = [...doc.querySelectorAll('#methode ~ p code')].map((c) => c.textContent).find((c) => c.includes('mesurer.mjs'));
    const options = lireArguments(commande.match(/"[^"]*"|\S+/g).slice(2).map((a) => a.replaceAll('"', '')));
    expect(options).toMatchObject({ url: 'https://nuitlucide.fr/musee/', cliquer: '#entrer-sans-son', attenteMs: 15000 });
  });

  it('ne pointe que vers des pages et des sections du README qui existent', () => {
    expect(verifierLiensInternes(doc, expect)).toBeGreaterThan(3);
    expect(verifierAncresReadme(doc, expect)).toBeGreaterThan(0);
  });

  it('reste sobre : ni émoji, ni style en ligne, ni script, et seulement des jetons de style', () => {
    verifierSobre(html, doc, expect);
  });
});
