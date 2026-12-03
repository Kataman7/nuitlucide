// Le contenu des salles, passé dans le plan du moteur 3D (www/musee/moteur/plan.js) : c'est le
// contrôle qui manquait le 3 décembre à 20h39, quand une disposition a décalé les salles.
import { describe, expect, it } from 'vitest';
import { chargerMusee } from '../../src/data/musee.js';
import { devant, planMusee, placerSalles } from '../../www/musee/moteur/plan.js';

const musee = chargerMusee();
const sansContenu = musee.salles.map(({ disposition, ...s }) => s);
const plan = planMusee(musee.salles, musee.oeuvres);
const dans = (r, x, z, marge = 0) => x >= r.x0 + marge && x <= r.x1 - marge && z >= r.z0 + marge && z <= r.z1 - marge;

describe('le contenu des salles dans le plan du moteur', () => {
  it('ne déplace aucune salle : la géométrie reste celle du moteur', () => {
    const avant = placerSalles(sansContenu).map(({ id, x0, x1, z0, z1, hauteur }) => ({ id, x0, x1, z0, z1, hauteur }));
    const apres = plan.places.map(({ id, x0, x1, z0, z1, hauteur }) => ({ id, x0, x1, z0, z1, hauteur }));
    expect(apres).toEqual(avant);
  });

  it('pose chaque œuvre à l’intérieur de sa salle, avec de la place devant elle pour la regarder', () => {
    for (const { salle, oeuvres } of plan.exposition) {
      for (const o of oeuvres) {
        expect(dans(salle, o.x, o.z, 0.1), `${o.id} dans ${salle.id}`).toBe(true);
        const vue = devant(o, 1.5);
        expect(dans(salle, vue.x, vue.z, 0.1), `on se tient devant ${o.id}`).toBe(true);
      }
    }
  });

  it('laisse au moins 1,5 m entre deux œuvres d’une même salle', () => {
    for (const { salle, oeuvres } of plan.exposition) {
      for (let i = 0; i < oeuvres.length; i += 1) {
        for (let j = i + 1; j < oeuvres.length; j += 1) {
          const d = Math.hypot(oeuvres[i].x - oeuvres[j].x, oeuvres[i].z - oeuvres[j].z);
          expect(d, `${oeuvres[i].id} et ${oeuvres[j].id} dans ${salle.id}`).toBeGreaterThanOrEqual(1.5);
        }
      }
    }
  });

  it('expose toutes les œuvres des salles thématiques, aux places données ; les phares restent au hall', () => {
    const exposees = plan.exposition.flatMap((e) => e.oeuvres.map((o) => o.id));
    const disposees = musee.salles.flatMap((s) => s.disposition?.oeuvres?.map((o) => o.id) ?? []).filter((id) => !plan.phares.includes(id));
    expect(plan.phares).toHaveLength(3);
    expect(disposees.length + plan.phares.length).toBe(musee.oeuvres.length);
    for (const id of disposees) expect(exposees).toContain(id);
  });
});
