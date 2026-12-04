// Le guide propose, le visiteur dispose. Deux sources : l'outil MCP du guide, qui rejoint le salon de la manette et
// propose une œuvre ({ t: 'aller', oeuvre }), et les visites composées (/musee/?visite=CODE, étapes servies par
// /api/visites/CODE). Un bandeau demande toujours : rien ne bouge sans un oui (A, Entrée ou « Y aller »).

// code d'une visite : 6 caractères sans 0, O, 1 ni I, casse indifférente
export const CODE_VISITE = /^[A-HJ-NP-Z2-9]{6}$/;

export function codeVisite(params) {
  const c = String(params?.get?.('visite') ?? '').toUpperCase();
  return CODE_VISITE.test(c) ? c : null;
}

// les étapes d'une visite : { titre, etapes: [{ id, titre }] } ou null (code inconnu, réseau absent)
export async function chargerVisite(code, envoyer = globalThis.fetch) {
  if (!code || typeof envoyer !== 'function') return null;
  try {
    const r = await envoyer(`/api/visites/${encodeURIComponent(code)}`);
    if (!r?.ok) return null;
    const v = await r.json();
    const etapes = (Array.isArray(v?.etapes) ? v.etapes : []).filter((e) => typeof e?.id === 'string');
    return etapes.length ? { titre: String(v.titre ?? 'Ta visite'), etapes } : null;
  } catch {
    return null;
  }
}

// une visite thématique du musée (/musee/?parcours=<id>, src/data/visites.json) : ses étapes et la phrase du gardien
export function parcoursDepuis(visites, id) {
  const v = (Array.isArray(visites) ? visites : []).find((x) => x?.id === id);
  // une étape est une œuvre ({ oeuvre }) ou une salle ({ salle }, on est mené à son entrée)
  const etapes = (v?.etapes ?? [])
    .filter((e) => typeof e?.oeuvre === 'string' || typeof e?.salle === 'string')
    .map((e) => (e.oeuvre ? { id: e.oeuvre, transition: e.transition ?? null } : { salle: e.salle, transition: e.transition ?? null }));
  return etapes.length ? { titre: String(v.titre ?? 'Visite'), etapes } : null;
}

// l'entrée d'une salle du plan : 1,5 m après sa porte, tourné vers son centre (repère de la caméra : -z devant)
export function entreeDeSalle(place, recul = 1.5) {
  if (!place?.porte) return null;
  const dx = place.cx - place.porte.x;
  const dz = place.cz - place.porte.z;
  const d = Math.hypot(dx, dz) || 1;
  return { x: place.porte.x + (dx / d) * recul, z: place.porte.z + (dz / d) * recul, yaw: Math.atan2(-dx, -dz) };
}

// le bandeau : un texte et deux boutons ; aller(id) mène devant l'œuvre et rend faux si elle n'est pas exposée
export function creerGuidage({ element, aller, allerSalle = () => false, titreDe = () => null, nomSalle = (id) => id, surOuverture = () => {} }) {
  const texte = element?.querySelector('.guidage-texte');
  const transition = element?.querySelector('.guidage-transition');
  const oui = element?.querySelector('.guidage-oui');
  const non = element?.querySelector('.guidage-non');
  let proposition = null;
  let visite = null;

  const afficher = (p) => {
    proposition = p;
    if (element) element.hidden = !p;
    if (p && texte) texte.textContent = p.texte;
    if (transition) {
      transition.hidden = !p?.transition;
      transition.textContent = p?.transition ?? '';
    }
    surOuverture(Boolean(p));
  };
  const titre = (id, defaut) => titreDe(id) ?? defaut ?? id;

  const proposerEtape = (i) => {
    const e = visite.etapes[i];
    const nom = e.salle ? nomSalle(e.salle) : titre(e.id, e.titre);
    afficher({ id: e.id ?? null, salle: e.salle ?? null, source: 'visite', etape: i, transition: e.transition ?? null, texte: `${visite.titre} · étape ${i + 1} / ${visite.etapes.length} : « ${nom} »` });
  };

  const guidage = {
    // le guide propose une œuvre (pas pendant une visite en cours : elle a la main)
    proposer(id) {
      if (typeof id !== 'string' || !/^[a-z0-9-]{1,80}$/.test(id) || visite) return false;
      afficher({ id, source: 'guide', texte: `Le guide propose : aller voir « ${titre(id)} »` });
      return true;
    },
    demarrerVisite(v) {
      if (!v?.etapes?.length) return false;
      visite = { titre: v.titre, etapes: v.etapes };
      proposerEtape(0);
      return true;
    },
    // oui : on y va ; dans une visite, l'étape suivante est proposée aussitôt
    accepter() {
      if (!proposition) return false;
      const p = proposition;
      const arrive = p.salle ? allerSalle(p.salle) : aller(p.id);
      if (p.source === 'visite' && p.etape + 1 < visite.etapes.length) proposerEtape(p.etape + 1);
      else {
        if (p.source === 'visite') visite = null;
        afficher(null);
      }
      return arrive;
    },
    // non : la proposition s'efface (et la visite s'arrête)
    refuser() {
      if (!proposition) return false;
      visite = null;
      afficher(null);
      return true;
    },
    get ouverte() {
      return proposition !== null;
    },
    get proposition() {
      return proposition;
    },
  };
  oui?.addEventListener('click', () => guidage.accepter());
  non?.addEventListener('click', () => guidage.refuser());
  return guidage;
}

// le bandeau dans la page
export function monterBandeau(doc = globalThis.document, tactile = false) {
  const el = doc.createElement('div');
  el.className = 'guidage';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-live', 'polite');
  el.hidden = true;
  el.innerHTML = `<p class="guidage-transition" hidden></p><p class="guidage-texte"></p>
    <p class="guidage-actions"><button type="button" class="bouton guidage-oui">Y aller${tactile ? '' : ' (Entrée)'}</button>
    <button type="button" class="bouton guidage-non">Non merci${tactile ? '' : ' (Échap)'}</button></p>`;
  doc.body?.append(el);
  return el;
}
