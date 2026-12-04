// La carte des commandes (H ou « ? », ou « Commandes » dans les Réglages) : tout ce qu'on peut faire, au clavier et à
// la souris, au téléphone-manette, ou au doigt. Les mêmes mots que le didacticiel et que les boutons du téléphone.
import { tr } from './textes.js';

// [action, clavier et souris, téléphone-manette, écran tactile]
export const LIGNES = [
  ['Regarder autour de toi', 'Souris', 'Stick droit', 'Glisse à droite de l’écran'],
  ['Marcher', 'ZQSD, WASD ou flèches', 'Stick gauche', 'Pouce à gauche de l’écran'],
  ['Courir', 'Tiens Maj', 'Tiens Courir, ou pousse le stick au bord', 'Tiens Courir, ou pousse le pouce au bord'],
  ['Allume ou éteins ta lampe', 'F', 'Lampe', 'Toujours allumée'],
  ['Réveiller une œuvre', 'Éclaire-la une seconde', 'Éclaire-la une seconde', 'Vise-la une seconde'],
  ['Agir, s’asseoir', 'E', 'A', 'Le bouton qui apparaît'],
  ['Se lever, dire non', 'Échap', 'Menu', 'Le bouton Se lever'],
  ['Le plan du musée', 'M', '—', 'Bouton Plan'],
  ['Photo souvenir', 'P', '—', 'Bouton Photo'],
  ['Réglages', 'Échap, souris libre', '—', 'Bouton Réglages'],
  ['Ces commandes', 'H ou ?', '—', 'Réglages, puis Commandes'],
];

export function monterAide({ doc = globalThis.document, tactile = Boolean(doc?.body?.classList?.contains('tactile')), lang = 'fr' } = {}) {
  const T = (phrase) => tr(lang, phrase);
  const colonnes = tactile ? [['Écran tactile', 3]] : [['Clavier et souris', 1], ['Téléphone-manette', 2]];
  const d = doc.createElement('dialog');
  d.className = 'nl-dialogue nl-commandes';
  d.setAttribute('aria-labelledby', 'nl-commandes-titre');
  d.setAttribute('aria-modal', 'true');
  if (lang === 'en') d.lang = 'en';
  d.innerHTML = `<h2 id="nl-commandes-titre" class="nl-titre">${T('Commandes')}</h2>
    <table class="nl-table">
      <thead><tr><th scope="col">${T('Action')}</th></tr></thead>
      <tbody></tbody>
    </table>
    <p class="nl-actions"><button type="button" class="bouton" data-fermer>${T('Retour au musée')}</button></p>`;
  const entete = d.querySelector('thead tr');
  for (const [titre] of colonnes) {
    const th = doc.createElement('th');
    th.scope = 'col';
    th.textContent = T(titre);
    entete.append(th);
  }
  const corps = d.querySelector('tbody');
  for (const ligne of LIGNES) {
    const rangee = doc.createElement('tr');
    const th = doc.createElement('th');
    th.scope = 'row';
    th.textContent = T(ligne[0]);
    rangee.append(th);
    for (const [, k] of colonnes) {
      const td = doc.createElement('td');
      td.textContent = T(ligne[k]);
      rangee.append(td);
    }
    corps.append(rangee);
  }
  doc.body.append(d);
  d.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if ((e.key === 'h' || e.key === 'H' || e.key === '?') && !e.repeat) {
      e.preventDefault?.();
      fermer();
    }
  });

  const ouvert = () => Boolean(d.open);
  function ouvrir() {
    if (ouvert()) return false;
    if (doc.pointerLockElement) doc.exitPointerLock?.();
    if (typeof d.showModal === 'function') d.showModal();
    else d.setAttribute('open', '');
    return true;
  }
  function fermer() {
    if (!ouvert()) return false;
    if (typeof d.close === 'function') d.close();
    else d.removeAttribute('open');
    return true;
  }
  d.querySelector('[data-fermer]').addEventListener('click', fermer);
  return {
    dialogue: d,
    ouvrir,
    fermer,
    basculer: () => (ouvert() ? fermer() : ouvrir()),
    get ouvert() {
      return ouvert();
    },
    demonter() {
      fermer();
      d.remove();
    },
  };
}
