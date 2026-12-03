// Le réveil des œuvres. Éclairée plus de 0,8 s, une œuvre se réveille : elle émet « souvenir-reveille ».
// Laissée dans le noir, elle se rendort doucement au bout de quelques secondes ; on peut la réveiller à nouveau.

export const SEUIL_REVEIL = 0.8;

export function creerReveil({ seuil = SEUIL_REVEIL, sommeil = 9, montee = 0.7, descente = 3.5, surReveil = () => {}, surSommeil = () => {} } = {}) {
  const etats = new Map();
  const reveillees = new Set();
  const etat = (id) => {
    let s = etats.get(id);
    if (!s) {
      s = { lumiere: 0, noir: 0, eveil: 0, eveillee: false, reveils: 0 };
      etats.set(id, s);
    }
    return s;
  };
  return {
    // eclairage : part de la lampe reçue (0 à 1) ; rend { eveil, progres, eveillee }
    maj(id, eclairage, dt) {
      const s = etat(id);
      if (eclairage > 0.15) {
        s.lumiere += dt * Math.min(1, eclairage * 1.5);
        s.noir = 0;
        if (!s.eveillee && s.lumiere >= seuil) {
          s.eveillee = true;
          s.reveils++;
          reveillees.add(id);
          surReveil(id, s.reveils);
        }
      } else {
        s.lumiere = Math.max(0, s.lumiere - dt * 0.8);
        s.noir += dt;
        if (s.eveillee && s.noir >= sommeil) {
          s.eveillee = false;
          surSommeil(id);
        }
      }
      const cible = s.eveillee ? 1 : 0;
      const vitesse = cible > s.eveil ? 1 / montee : 1 / descente;
      s.eveil = cible > s.eveil ? Math.min(cible, s.eveil + dt * vitesse) : Math.max(cible, s.eveil - dt * vitesse);
      return { eveil: s.eveil, progres: Math.min(1, s.lumiere / seuil), eveillee: s.eveillee };
    },
    // nombre d'œuvres réveillées au moins une fois pendant la visite
    get trouvees() {
      return reveillees.size;
    },
    etat: (id) => ({ ...etat(id) }),
  };
}

// l'événement que la manette, le compteur et le cartel écoutent
export function emettreReveil(cible, oeuvre, total) {
  const detail = { id: oeuvre.id, titre: oeuvre.titre, annee: oeuvre.annee, type: oeuvre.type, resume: oeuvre.resume, trouvees: total };
  cible.dispatchEvent(new CustomEvent('souvenir-reveille', { detail }));
  return detail;
}
