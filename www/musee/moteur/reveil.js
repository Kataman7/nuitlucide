// Le réveil des œuvres. Éclairée plus de 0,8 s, une œuvre se réveille : elle émet « souvenir-reveille ».
// Laissée dans le noir, elle se rendort doucement au bout de quelques secondes ; on peut la réveiller à nouveau.

export const SEUIL_REVEIL = 0.8;

// montée en 900 ms (la lumière gagne), descente en 4 s (l'oubli est progressif) : durées de la direction artistique
export function creerReveil({ seuil = SEUIL_REVEIL, sommeil = 9, montee = 0.9, descente = 4, surReveil = () => {}, surSommeil = () => {} } = {}) {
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
    // reprise d'une visite : ces œuvres comptent comme déjà réveillées, sans événement ni signalement
    restaurer(ids = []) {
      for (const id of ids) {
        if (typeof id !== 'string') continue;
        reveillees.add(id);
        const s = etat(id);
        s.reveils = Math.max(1, s.reveils);
      }
      return reveillees.size;
    },
  };
}

// compteur collectif « souvenirs réveillés par les visiteurs » : un appel, sans jamais gêner le jeu
export function signalerReveil(id, envoyer = globalThis.fetch) {
  if (typeof envoyer !== 'function') return Promise.resolve(null);
  return Promise.resolve()
    .then(() => envoyer('/api/souvenirs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }), keepalive: true }))
    .then((r) => (r?.ok ? r.json() : null))
    .catch(() => null);
}

// l'événement que la manette, le compteur et le cartel écoutent
export function emettreReveil(cible, oeuvre, total) {
  const { id, titre, annee, type, resume, qui, lieu, inventaire } = oeuvre;
  const detail = { id, titre, annee, type, resume, qui, lieu, inventaire, trouvees: total };
  // émis sur document et propagé jusqu'à window : la visite sans 3D, la machine et le compteur l'écoutent
  cible.dispatchEvent(new CustomEvent('souvenir-reveille', { detail, bubbles: true }));
  return detail;
}
