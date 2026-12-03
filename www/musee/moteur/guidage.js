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

// le bandeau : un texte et deux boutons ; aller(id) mène devant l'œuvre et rend faux si elle n'est pas exposée
export function creerGuidage({ element, aller, titreDe = () => null, surOuverture = () => {} }) {
  const texte = element?.querySelector('.guidage-texte');
  const oui = element?.querySelector('.guidage-oui');
  const non = element?.querySelector('.guidage-non');
  let proposition = null;
  let visite = null;

  const afficher = (p) => {
    proposition = p;
    if (element) element.hidden = !p;
    if (p && texte) texte.textContent = p.texte;
    surOuverture(Boolean(p));
  };
  const titre = (id, defaut) => titreDe(id) ?? defaut ?? id;

  const proposerEtape = (i) => {
    const e = visite.etapes[i];
    afficher({ id: e.id, source: 'visite', etape: i, texte: `${visite.titre} · étape ${i + 1} / ${visite.etapes.length} : « ${titre(e.id, e.titre)} »` });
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
      const arrive = aller(p.id);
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
  el.innerHTML = `<p class="guidage-texte"></p>
    <p class="guidage-actions"><button type="button" class="bouton guidage-oui">Y aller${tactile ? '' : ' (Entrée)'}</button>
    <button type="button" class="bouton guidage-non">Non merci${tactile ? '' : ' (Échap)'}</button></p>`;
  doc.body?.append(el);
  return el;
}
