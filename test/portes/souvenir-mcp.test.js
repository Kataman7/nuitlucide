// L'outil « deposer_souvenir_futur » : listes fermées, rien d'accroché sans confirmation, mêmes limites
// que la borne de l'exposition.
import { describe, expect, it, vi } from 'vitest';
import { REFUS_EXPOSITION } from '../../src/mcp/exposition.js';
import { appMcp, outil, rpc } from './outils.js';

const CHOIX = { domaine: 'ocean', porteurs: 'voisins', reussite: 'poissons', annee: '2032' };
const deposer = (app, args = {}) => outil(app, 'deposer_souvenir_futur', args);

describe('l’outil deposer_souvenir_futur', () => {
  it('donne les listes quand on ne sait encore rien, sans rien accrocher', async () => {
    const { app, exposition } = appMcp();
    const r = await deposer(app);
    expect(r.erreur).toBe(false);
    expect(r.phrase).toContain('Rien n’est accroché');
    expect(r.donnees.etapes.map((e) => e.id)).toEqual(['domaine', 'porteurs', 'reussite', 'annee']);
    expect(exposition.liste().depots).toBe(0);
  });

  it('refuse un choix hors des listes ou incomplet', async () => {
    const { app, exposition } = appMcp();
    for (const args of [{ ...CHOIX, domaine: 'lune' }, { domaine: 'ocean' }, { ...CHOIX, reussite: 'repousser' }, { confirmer: true, porteurs: 'voisins' }]) {
      const r = await deposer(app, args);
      expect(r.erreur, JSON.stringify(args)).toBe(true);
      expect(r.donnees.etapes).toHaveLength(4);
    }
    expect(exposition.liste().depots).toBe(0);
  });

  it('annonce la proposition et attend l’accord du visiteur', async () => {
    const { app, exposition } = appMcp();
    const r = await deposer(app, CHOIX);
    expect(r.phrase).toContain('ont fait revenir les poissons, en 2032');
    expect(r.donnees).toEqual({ confirmationRequise: true });
    const sans = await deposer(app, { ...CHOIX, reussite: undefined, confirmer: false });
    expect(sans.phrase).toContain('le gardien tirera la réussite');
    expect(exposition.liste().depots).toBe(0);
  });

  it('accroche au mur après confirmation, puis respecte les limites de la borne', async () => {
    const { app, exposition, logger } = appMcp();
    const info = vi.spyOn(logger, 'info');
    const r = await deposer(app, { ...CHOIX, confirmer: true });
    expect(r.erreur).toBe(false);
    expect(r.phrase).toContain('est accroché au mur de la baie');
    expect(r.donnees.mur).toBe('https://musee.test/exposition');
    expect(exposition.liste().souvenirs[0]).toMatchObject({ numero: r.donnees.souvenir.numero, qui: 'Les voisins d’un même immeuble', annee: 2032 });
    expect(info).toHaveBeenCalledWith('mcp', 'Souvenir du futur déposé par un assistant', expect.objectContaining({ par: 'secours' }));
    await deposer(app, { ...CHOIX, confirmer: true });
    await deposer(app, { ...CHOIX, confirmer: true });
    expect(await deposer(app, { ...CHOIX, confirmer: true })).toMatchObject({ erreur: true, phrase: REFUS_EXPOSITION.visiteur });
    expect(exposition.liste().depots).toBe(3);
  });

  it('laisse relire le mur comme une ressource, tel qu’au terminal', async () => {
    const { app, exposition } = appMcp();
    await deposer(app, { ...CHOIX, confirmer: true });
    const [mur] = (await rpc(app, 'resources/read', { uri: 'musee://exposition' })).body.result.contents;
    expect(mur.mimeType).toBe('text/plain');
    expect(mur.text).toContain('TON SOUVENIR DU FUTUR');
    expect(mur.text.replace(/\s+/g, ' ')).toContain('1 souvenir rapporté par les visiteurs.');
    expect(mur.text).toContain(exposition.liste().souvenirs[0].numero);
    expect(mur.text).toContain('https://musee.test/exposition');
  });

  it('propose une invite qui ne laisse rien accrocher sans un oui', async () => {
    const { app } = appMcp();
    const invite = (await rpc(app, 'prompts/get', { name: 'souvenir_du_futur' })).body.result.messages[0].content.text;
    expect(invite).toContain('deposer_souvenir_futur');
    expect(invite).toContain('tant que je n’ai pas dit oui');
  });
});
