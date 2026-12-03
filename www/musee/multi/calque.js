// Ce qui s'affiche par-dessus la 3D : le nom des lucioles proches, leurs signes, les annonces,
// et les 4 boutons de signes (touches 1 à 4). Rien n'est saisi : pas de texte libre.
import { EMOTES } from './protocole.js';

export const TEXTES_EMOTES = { salut: 'Salut !', regarde: 'Regarde ici', bravo: 'Bravo !', suivre: 'Suis-moi' };
export const DUREE_EMOTE = 2500;
export const DISTANCE_NOMS = 16;
const TOUCHES = { Digit1: 'salut', Digit2: 'regarde', Digit3: 'bravo', Digit4: 'suivre', Numpad1: 'salut', Numpad2: 'regarde', Numpad3: 'bravo', Numpad4: 'suivre' };

export function monterCalque(doc, { fenetre = doc.defaultView, surEmote = () => {} } = {}) {
  const racine = doc.createElement('div');
  racine.className = 'multi';
  racine.innerHTML = `<div class="multi-noms" aria-hidden="true"></div>
    <p class="multi-presence" role="status" aria-live="polite"></p>
    <p class="multi-lecteur" aria-live="polite"></p>
    <p class="multi-annonce" role="status" aria-live="assertive"></p>
    <div class="multi-emotes" role="group" aria-label="Faire signe aux autres visiteurs" hidden>
      ${EMOTES.map((e, k) => `<button type="button" class="multi-emote" data-emote="${e}" aria-keyshortcuts="${k + 1}">${TEXTES_EMOTES[e]}</button>`).join('')}
    </div>`;
  doc.body.append(racine);
  const noms = racine.querySelector('.multi-noms');
  const presence = racine.querySelector('.multi-presence');
  const lecteur = racine.querySelector('.multi-lecteur');
  const annonce = racine.querySelector('.multi-annonce');
  const barre = racine.querySelector('.multi-emotes');
  const etiquettes = new Map(); // i → élément
  let finAnnonce = null;

  barre.addEventListener('click', (e) => {
    const e2 = e.target.closest?.('[data-emote]')?.dataset.emote;
    if (e2) surEmote(e2);
  });
  const clavier = (e) => {
    const emote = TOUCHES[e.code];
    if (emote && !barre.hidden && !e.repeat) surEmote(emote);
  };
  fenetre?.addEventListener('keydown', clavier);

  function etiquette(i, nom) {
    let el = etiquettes.get(i);
    if (!el) {
      el = doc.createElement('p');
      el.className = 'multi-nom';
      el.innerHTML = '<span class="multi-nom-texte"></span><span class="multi-nom-signe"></span>';
      noms.append(el);
      etiquettes.set(i, el);
    }
    el.querySelector('.multi-nom-texte').textContent = nom;
    return el;
  }

  return {
    racine,
    /** Nombre de visiteurs dans l'instance (soi compris). */
    /** Arrivées et départs, dits aux lecteurs d'écran seulement (rien ne s'affiche). */
    dire(texte) {
      lecteur.textContent = texte;
    },
    presence(n, moi) {
      barre.hidden = n < 2;
      presence.textContent = n < 2 ? '' : `${n} lucioles dans le musée. Tu es ${moi}.`;
    },
    /**
     * Place les noms à l'écran. points : [{ i, nom, ecran: { x, y, visible }, signe }]
     * ecran.x et ecran.y en pixels.
     */
    placer(points) {
      const vus = new Set();
      for (const { i, nom, ecran, signe } of points) {
        const el = etiquette(i, nom);
        vus.add(i);
        // hors champ : un repère au bord de l'écran (point, et le signe s'il y en a un)
        const bord = !ecran.visible && ecran.bord;
        el.hidden = !ecran.visible && !bord;
        el.classList.toggle('hors-champ', Boolean(bord));
        if (el.hidden) continue;
        const { x, y } = bord || ecran;
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, ${bord ? '-50%' : '-100%'})`;
        // un signe reste lisible de loin ; le nom seul s'estompe avec la distance
        el.style.opacity = signe || bord ? '1' : (ecran.nettete ?? 1).toFixed(2);
        el.querySelector('.multi-nom-signe').textContent = signe ? TEXTES_EMOTES[signe] ?? '' : '';
        el.classList.toggle('signe', Boolean(signe));
      }
      for (const [i, el] of etiquettes) {
        if (!vus.has(i)) {
          el.remove();
          etiquettes.delete(i);
        }
      }
    },
    annoncer(texte, duree = 4000, minuterie = globalThis.setTimeout?.bind(globalThis)) {
      annonce.textContent = texte;
      annonce.classList.add('visible');
      const jeton = Symbol('annonce');
      finAnnonce = jeton;
      minuterie?.(() => {
        if (finAnnonce !== jeton) return;
        annonce.classList.remove('visible');
        annonce.textContent = '';
      }, duree);
    },
    retirer() {
      fenetre?.removeEventListener('keydown', clavier);
      racine.remove();
    },
  };
}
