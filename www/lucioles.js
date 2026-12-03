// Les 20 lucioles : une par édition de la Nuit de l'Info, cachées dans le noir du
// musée. La lampe (ou le focus clavier) les révèle ; en attraper une ouvre la carte
// de son année. Les 20 réunies déclenchent le final : il est 16:39, tout s'allume.

export const TOTAL = 20;
export const CLE = 'nl-lucioles';
export const PORTEE = 150;

function lire(stockage) {
  try {
    const t = JSON.parse(stockage?.getItem(CLE) ?? '[]');
    return new Set(Array.isArray(t) ? t.map(String) : []);
  } catch {
    return new Set();
  }
}

function ecrire(stockage, trouvees) {
  try {
    stockage?.setItem(CLE, JSON.stringify([...trouvees]));
  } catch {
    // Stockage bloqué : les lucioles restent trouvées le temps de la visite.
  }
}

export function creerLucioles(doc = document, { stockage = globalThis.localStorage, portee = PORTEE, surFinal = () => {}, surTrouvee = () => {} } = {}) {
  const lucioles = [...doc.querySelectorAll('[data-luciole]')];
  // La lampe révèle aussi les curiosités (cuvette, mule, serpent, troll) cachées dans les salles.
  const revelables = [...doc.querySelectorAll('[data-luciole], [data-curiosite]')];
  const trouvees = lire(stockage);
  const nombre = doc.getElementById('nuits-nombre');
  const annonce = doc.getElementById('annonce');
  let finale = false;

  function marquer(annee) {
    doc.querySelector(`[data-luciole="${annee}"]`)?.setAttribute('data-trouvee', '');
    doc.getElementById(`edition-${annee}`)?.setAttribute('data-trouvee', '');
  }

  function afficher() {
    if (nombre) nombre.textContent = String(trouvees.size);
  }

  // `enDirect` : la vingtième luciole vient d'être attrapée. Au rechargement d'une visite
  // déjà finie, la plaque reste visible mais le musée ne se rallume pas tout seul.
  function terminer(enDirect = true) {
    if (finale) return;
    finale = true;
    const final = doc.getElementById('final');
    if (final) {
      final.hidden = false;
      if (enDirect) final.querySelector('h2')?.focus();
    }
    if (enDirect) surFinal();
  }

  function trouver(annee) {
    const cle = String(annee);
    if (trouvees.has(cle)) return false;
    trouvees.add(cle);
    ecrire(stockage, trouvees);
    marquer(cle);
    afficher();
    if (annonce) annonce.textContent = `Nuit ${cle} retrouvée : ${trouvees.size} sur ${TOTAL}.`;
    surTrouvee(cle);
    if (trouvees.size >= TOTAL) terminer();
    return true;
  }

  // Appelée par la lampe : une luciole proche du faisceau devient visible.
  function eclairer(x, y, allumee = true) {
    for (const l of revelables) {
      const r = l.getBoundingClientRect();
      const proche = allumee && Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y) <= portee;
      l.toggleAttribute('data-visible', proche);
    }
  }

  for (const l of lucioles) {
    l.addEventListener('click', () => {
      trouver(l.dataset.luciole);
      // La luciole ouvre la carte de son année, sauf au final qui prend la place.
      if (!finale) doc.getElementById(`edition-${l.dataset.luciole}`)?.scrollIntoView?.({ block: 'center' });
    });
  }
  for (const annee of trouvees) marquer(annee);
  afficher();
  if (trouvees.size >= TOTAL) terminer(false);

  return { trouver, eclairer, terminer, get trouvees() { return trouvees.size; } };
}
