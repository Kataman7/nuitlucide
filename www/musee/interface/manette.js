// « Transforme ton téléphone en manette » : sur ordinateur, un bouton en haut à droite tant qu'aucun téléphone n'est
// relié. Il ouvre le panneau de la manette de l'entrée (QR, adresse, code), déplacé ici : une seule liaison pour toute
// la visite. Téléphone relié, le bouton devient un petit voyant « Manette connectée ». Jamais sur un téléphone seul.

import { tr } from './textes.js';

export const TEXTES = {
  inviter: 'Transforme ton téléphone en manette',
  connecte: 'Manette connectée',
  titre: 'Ton téléphone devient la manette',
  aide: 'Scanne le QR avec l’appareil photo du téléphone, ou tape l’adresse. Rien à installer.',
  fermer: 'Fermer',
};

// délai avant de refermer le panneau quand le téléphone vient de se relier (le temps de lire « connecté »)
export const DELAI_FERMETURE = 1600;

export const nombreTelephones = (panneau) => Number(panneau?.dataset?.telephones) || 0;

export function monterBoutonManette({
  doc = globalThis.document,
  conteneur,
  panneau = doc?.querySelector?.('#manette'),
  tactile = Boolean(doc?.body?.classList?.contains('tactile')),
  Observateur = globalThis.MutationObserver,
  minuterie = globalThis.setTimeout,
  textes = TEXTES,
  lang = 'fr',
} = {}) {
  const T = (phrase) => tr(lang, phrase);
  if (!panneau || !conteneur || tactile) return null;
  const bouton = doc.createElement('button');
  bouton.type = 'button';
  bouton.className = 'nl-manette-bouton';
  bouton.setAttribute('aria-expanded', 'false');
  bouton.setAttribute('aria-controls', 'nl-manette-fenetre');
  const fenetre = doc.createElement('section');
  fenetre.id = 'nl-manette-fenetre';
  fenetre.className = 'nl-fenetre nl-manette-fenetre';
  fenetre.hidden = true;
  fenetre.tabIndex = -1;
  fenetre.setAttribute('aria-labelledby', 'nl-manette-titre');
  fenetre.innerHTML = `<h2 id="nl-manette-titre" class="nl-titre"></h2>
    <p class="nl-aide"></p>
    <div class="nl-manette-place"></div>
    <button type="button" class="nl-fermer bouton-second"></button>`;
  if (lang === 'en') fenetre.lang = 'en';
  fenetre.querySelector('.nl-titre').textContent = T(textes.titre);
  fenetre.querySelector('.nl-aide').textContent = T(textes.aide);
  const fermerBouton = fenetre.querySelector('.nl-fermer');
  fermerBouton.textContent = T(textes.fermer);
  conteneur.append(bouton, fenetre);

  let deplace = false;
  let connecte = null;
  const ouvert = () => !fenetre.hidden;

  const ouvrir = () => {
    if (!deplace) {
      fenetre.querySelector('.nl-manette-place').append(panneau);
      panneau.hidden = false;
      deplace = true;
    }
    // le salon s'ouvre au premier passage : le QR arrive sans second clic
    const lancer = panneau.querySelector('.manette-ouvrir');
    if (lancer && !lancer.disabled && !lancer.hidden) lancer.click();
    fenetre.hidden = false;
    bouton.setAttribute('aria-expanded', 'true');
    fenetre.focus?.();
    return true;
  };
  const fermer = () => {
    if (!ouvert()) return false;
    const avaitFocus = fenetre.contains(doc.activeElement);
    fenetre.hidden = true;
    bouton.setAttribute('aria-expanded', 'false');
    if (avaitFocus) bouton.focus?.();
    return true;
  };
  const basculer = () => (ouvert() ? fermer() : ouvrir());

  const maj = () => {
    const n = nombreTelephones(panneau);
    const etait = connecte;
    connecte = n > 0;
    if (etait === connecte) return;
    bouton.dataset.etat = connecte ? 'connecte' : 'libre';
    bouton.textContent = T(connecte ? textes.connecte : textes.inviter);
    // relié pendant que le panneau est ouvert : il se referme seul, la main revient au jeu
    if (connecte && etait === false && ouvert()) minuterie(() => connecte && fermer(), DELAI_FERMETURE);
  };

  bouton.addEventListener('click', basculer);
  fermerBouton.addEventListener('click', fermer);
  // les touches tapées dans le panneau ne font pas marcher le visiteur ; Échap le referme
  fenetre.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      fermer();
    }
  });
  // retour au jeu (souris reprise) : le panneau s'efface
  const surVerrou = () => doc.pointerLockElement && fermer();
  doc.addEventListener('pointerlockchange', surVerrou);
  const observateur = typeof Observateur === 'function' ? new Observateur(maj) : null;
  observateur?.observe(panneau, { attributes: true, attributeFilter: ['data-telephones'] });
  maj();

  return {
    bouton,
    fenetre,
    ouvrir,
    fermer,
    maj,
    get connecte() {
      return connecte;
    },
    get ouvert() {
      return ouvert();
    },
    demonter() {
      observateur?.disconnect();
      doc.removeEventListener('pointerlockchange', surVerrou);
      bouton.remove();
      fenetre.remove();
    },
  };
}
