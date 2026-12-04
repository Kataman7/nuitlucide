// Mentions légales et confidentialité (src/musee/legal.js, src/data/site.json) : vraies,
// complètes, et plus aucun « [à remplir] » de gabarit sur aucune page du site.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { lireSite } from '../../src/data/musee.js';
import { createLogger } from '../../src/logs/logger.js';
import { renderConfidentialite, renderMentions, TRAITEMENTS } from '../../src/musee/legal.js';

const racine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const site = lireSite();

// Le texte visible d'une page : sans commentaires, scripts, styles ni balises.
const texteVisible = (html) => html
  .replace(/<!--[\s\S]*?-->/g, ' ')
  .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<[^>]+>/g, ' ');
const GABARIT = /\[[^\]\n]{1,60}\]/;

function pages(dossier) {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = path.join(dossier, nom);
    if (statSync(chemin).isDirectory()) return pages(chemin);
    return nom.endsWith('.html') ? [chemin] : [];
  });
}

describe('mentions légales et confidentialité', () => {
  it('ne montrent aucun emplacement de gabarit à remplir', () => {
    for (const html of [renderMentions(site), renderConfidentialite(site)]) {
      expect(texteVisible(html)).not.toMatch(GABARIT);
    }
  });

  it('aucune page du site ne montre de gabarit à remplir', () => {
    for (const fichier of pages(path.join(racine, 'www'))) {
      expect(texteVisible(readFileSync(fichier, 'utf8')), path.relative(racine, fichier)).not.toMatch(GABARIT);
    }
  });

  it('écrivent le contact une seule fois, dans les données, et le réutilisent partout', () => {
    const brut = readFileSync(path.join(racine, 'src', 'data', 'site.json'), 'utf8');
    expect(brut.split(site.contact)).toHaveLength(2);
    expect(readFileSync(path.join(racine, 'src', 'musee', 'legal.js'), 'utf8')).not.toContain(site.contact);
    expect(renderMentions(site)).toContain(`href="mailto:${site.contact}"`);
    expect(renderConfidentialite(site)).toContain(`href="mailto:${site.contact}"`);
  });

  it('soustraient chaque adresse au masquage du CDN, qui la remplacerait par des crochets', () => {
    for (const html of [renderMentions(site), renderConfidentialite(site)]) {
      const liens = html.match(/<a href="mailto:/g);
      const proteges = html.match(/<!--email_off--><a href="mailto:[^"]+">[^<]+<\/a><!--\/email_off-->/g);
      expect(proteges).toHaveLength(liens.length);
    }
  });

  it('nomment l’éditeur, le directeur de la publication et les deux hébergeurs', () => {
    const html = renderMentions(site);
    expect(html).toContain('LUCIA CAMINOS');
    expect(html).toContain(site.directeur);
    for (const h of site.hebergeurs) expect(html).toContain(h.nom);
    expect(html).toContain('+33 9 72 10 10 07');
    expect(html).toContain(site.medias);
  });

  it('décrivent chaque traitement réel du site, avec sa durée', () => {
    const noms = TRAITEMENTS.map((t) => t[0]).join(' ');
    for (const mot of ['audience', 'Journal', 'guide', 'anti-robots', 'Visites composées', 'Musée partagé', 'souvenirs', 'labo', 'Manette', 'Ton souvenir du futur']) expect(noms).toContain(mot);
    expect(renderConfidentialite(site)).toContain('challenges.cloudflare.com');
    for (const t of TRAITEMENTS) expect(t).toHaveLength(5);
    const html = renderConfidentialite(site);
    expect(html).toContain('395 jours');
    expect(html).toContain('Aucun cookie');
    expect(html).toContain('Anthropic');
    expect(html).toContain('4 décembre 2026');
  });

  it('sont servies par le site, en HTML revalidé', async () => {
    const app = createApp({ logger: createLogger() });
    for (const url of ['/mentions-legales', '/confidentialite']) {
      const res = await request(app).get(url);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/html/);
      expect(res.headers['cache-control']).toBe('no-cache');
      expect(res.text).toContain(site.contact);
    }
  });
});
