// La visite guidée pas à pas, dans la visite sans 3D. Les parcours sont déjà dans la page
// (rendus par le serveur depuis src/data/visites.json) ; ce module ajoute le bandeau du
// gardien : il dit sa phrase, amène l'œuvre à l'écran et braque la lampe dessus. Le focus
// reste sur les boutons : Entrée, Entrée, Entrée suffit à faire la visite au clavier.

import { langueDe, texte } from './langue.js';

export const DELAI_LAMPE = 450;

// { id → { titre, etapes: [{ cible, transition }] } }, lu dans les <details data-visite> ; la cible
// est l'ancre de l'étape : « oeuvre-… » ou « salle-… ».
export function lireParcours(doc = document) {
  const parcours = new Map();
  for (const d of doc.querySelectorAll('details[data-visite]')) {
    const etapes = [...d.querySelectorAll('[data-etape]')].map((li) => ({
      cible: li.dataset.etape,
      transition: li.querySelector('.visite-transition')?.textContent ?? '',
    }));
    parcours.set(d.dataset.visite, { titre: d.querySelector('.visite-guidee-titre')?.textContent ?? '', etapes });
  }
  return parcours;
}

const champDeSaisie = (el) => /^(INPUT|TEXTAREA|SELECT)$/.test(el?.tagName ?? '') || el?.isContentEditable;

export function creerVisiteGuidee(doc = document, { lampe = null, reduit = false, planifier = (fn, ms) => setTimeout(fn, ms) } = {}) {
  const bandeau = doc.getElementById('guide-visite');
  const titre = doc.getElementById('guide-visite-titre');
  const transition = doc.getElementById('guide-visite-transition');
  const precedente = doc.getElementById('guide-precedente');
  const suivante = doc.getElementById('guide-suivante');
  const parcours = lireParcours(doc);
  let courant = null;
  let id = null;
  let i = 0;

  function eclairer(cartel) {
    if (!cartel || !lampe) return;
    planifier(() => {
      const r = cartel.getBoundingClientRect();
      lampe.viser(r.left + r.width / 2, r.top + Math.min(r.height / 2, 200));
    }, reduit ? 0 : DELAI_LAMPE);
  }

  // Les libellés suivent la langue de l'interface ; la phrase du gardien reste en français.
  function libeller() {
    const { etapes } = courant;
    const lang = langueDe(doc);
    titre.textContent = texte('guideEtape', lang, { titre: courant.titre, n: i + 1, total: etapes.length });
    suivante.textContent = texte(i === etapes.length - 1 ? 'guideTerminer' : 'guideSuivante', lang);
  }

  function montrer() {
    const { etapes } = courant;
    const e = etapes[i];
    transition.textContent = e.transition;
    precedente.disabled = i === 0;
    libeller();
    const cartel = doc.getElementById(e.cible);
    cartel?.scrollIntoView?.({ block: 'start', behavior: reduit ? 'auto' : 'smooth' });
    eclairer(cartel);
  }

  function suivre(visite) {
    if (!parcours.has(visite)) return false;
    courant = parcours.get(visite);
    id = visite;
    i = 0;
    bandeau.hidden = false;
    doc.body.dataset.visiteGuidee = visite;
    montrer();
    suivante.focus();
    return true;
  }

  function terminer(finie = false) {
    if (!courant) return;
    const fini = id;
    courant = null;
    id = null;
    bandeau.hidden = true;
    delete doc.body.dataset.visiteGuidee;
    if (finie) doc.dispatchEvent(new CustomEvent('visite-guidee-finie', { detail: { id: fini } }));
    doc.querySelector(`[data-suivre="${fini}"]`)?.focus();
  }

  function avancer(pas) {
    if (!courant) return;
    const j = i + pas;
    if (j < 0) return;
    if (j >= courant.etapes.length) {
      terminer(true);
      return;
    }
    i = j;
    montrer();
  }

  for (const bouton of doc.querySelectorAll('[data-suivre]')) {
    bouton.hidden = false;
    bouton.addEventListener('click', () => suivre(bouton.dataset.suivre));
  }
  precedente.addEventListener('click', () => avancer(-1));
  suivante.addEventListener('click', () => avancer(1));
  doc.getElementById('guide-quitter').addEventListener('click', () => terminer());
  doc.addEventListener('langue-changee', () => { if (courant) libeller(); });
  doc.addEventListener('keydown', (e) => {
    if (!courant || champDeSaisie(e.target)) return;
    if (e.key === 'ArrowRight') avancer(1);
    else if (e.key === 'ArrowLeft') avancer(-1);
    else if (e.key === 'Escape') terminer();
  });

  return {
    suivre,
    avancer,
    terminer,
    get visite() { return id; },
    get etape() { return courant ? i : -1; },
  };
}
