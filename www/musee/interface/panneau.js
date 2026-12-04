// Le panneau Réglages : Échap (souris libre) ou le bouton du coin. Regard, son, lecture, vue. Chaque contrôle écrit
// aussitôt dans le magasin de réglages ; le moteur applique, l'interface pose la lecture. Une vraie fenêtre modale
// (<dialog>) : le focus y reste, Échap la ferme, les touches tapées dedans ne font pas marcher le visiteur.

import { tr } from './textes.js';

const pourcent = (v) => `${Math.round(v * 100)} %`;

// les contrôles, dans l'ordre d'affichage ; « pour » limite un contrôle à l'ordinateur ou au tactile
export const GROUPES = [
  {
    titre: 'Regard',
    controles: [
      { cle: 'regard.souris', libelle: 'Souris', type: 'curseur', min: 0.3, max: 3, pas: 0.1, pour: 'ordinateur' },
      { cle: 'regard.manette', libelle: 'Téléphone-manette', type: 'curseur', min: 0.3, max: 3, pas: 0.1, pour: 'ordinateur' },
      { cle: 'regard.tactile', libelle: 'Doigt', type: 'curseur', min: 0.3, max: 3, pas: 0.1, pour: 'tactile' },
      { cle: 'regard.inverser', libelle: 'Inverser l’axe vertical', type: 'case' },
    ],
  },
  {
    titre: 'Son',
    controles: [
      { cle: 'volume', libelle: 'Volume', type: 'curseur', min: 0, max: 1, pas: 0.05 },
      {
        cle: 'voix',
        libelle: 'Voix',
        type: 'choix',
        options: [
          ['toutes', 'Toutes'],
          ['essentielles', 'Essentielles'],
          ['aucune', 'Aucune'],
        ],
      },
    ],
  },
  {
    titre: 'Lecture',
    controles: [
      {
        cle: 'texte',
        libelle: 'Taille du texte',
        type: 'choix',
        options: [
          ['normal', 'Normale'],
          ['grand', 'Grande'],
          ['tres-grand', 'Très grande'],
        ],
      },
      { cle: 'contraste', libelle: 'Contraste élevé', type: 'case' },
      { cle: 'mouvementReduit', libelle: 'Mouvement réduit', type: 'case' },
    ],
  },
  {
    titre: 'Vue',
    vue: true,
    controles: [
      {
        cle: 'vue',
        libelle: 'Caméra',
        type: 'choix',
        options: [
          ['1re', 'À la 1re personne'],
          ['3e', 'À la 3e personne'],
        ],
      },
    ],
  },
];

const idDe = (cle, suffixe = '') => `nl-r-${cle.replace(/\W/g, '-')}${suffixe}`;

// chaque contrôle par sa clé, pour dire ce qui vient d'être enregistré
const CONTROLES = new Map(GROUPES.flatMap((g) => g.controles.map((c) => [c.cle, c])));

// la phrase lue après un changement : « Enregistré : Contraste élevé, activé. » ; rien pour un curseur, que le
// lecteur d'écran annonce déjà par sa valeur
export function annonceDe(cle, v, lang = 'fr') {
  if (cle === null) return tr(lang, 'Réglages rétablis.');
  const c = CONTROLES.get(cle);
  if (!c || c.type === 'curseur') return null;
  const valeur = c.type === 'case' ? (v ? 'activé' : 'désactivé') : (c.options.find(([o]) => o === v)?.[1] ?? String(v));
  return tr(lang, 'Enregistré : {libelle}, {valeur}.', { libelle: tr(lang, c.libelle), valeur: tr(lang, valeur) });
}

function poserControle(doc, c, T = (x) => x) {
  const bloc = doc.createElement('div');
  bloc.className = `nl-controle nl-${c.type}`;
  if (c.type === 'curseur') {
    const id = idDe(c.cle);
    bloc.innerHTML = `<label for="${id}"></label><input id="${id}" type="range"><output for="${id}"></output>`;
    bloc.querySelector('label').textContent = T(c.libelle);
    Object.assign(bloc.querySelector('input'), { min: String(c.min), max: String(c.max), step: String(c.pas) });
  } else if (c.type === 'case') {
    const id = idDe(c.cle);
    bloc.innerHTML = `<input id="${id}" type="checkbox"><label for="${id}"></label>`;
    bloc.querySelector('label').textContent = T(c.libelle);
  } else {
    const f = doc.createElement('fieldset');
    f.className = 'nl-options';
    const l = doc.createElement('legend');
    l.textContent = T(c.libelle);
    f.append(l);
    c.options.forEach(([valeur, texte], k) => {
      const id = idDe(c.cle, `-${k}`);
      const o = doc.createElement('span');
      o.innerHTML = `<input id="${id}" type="radio" name="${idDe(c.cle)}"><label for="${id}"></label>`;
      o.querySelector('input').value = valeur;
      o.querySelector('label').textContent = T(texte);
      f.append(o);
    });
    bloc.append(f);
  }
  for (const i of bloc.querySelectorAll('input')) i.dataset.cle = c.cle;
  return bloc;
}

export function monterReglages({
  doc = globalThis.document,
  conteneur,
  reglages,
  tactile = Boolean(doc?.body?.classList?.contains('tactile')),
  vue = false,
  canvas = doc?.querySelector?.('#scene'),
  occupe = () => false,
  lang = 'fr',
  surCommandes = null,
} = {}) {
  if (!reglages || !conteneur) return null;
  const T = (phrase) => tr(lang, phrase);
  const bouton = doc.createElement('button');
  bouton.type = 'button';
  bouton.className = 'nl-reglages-bouton';
  bouton.textContent = T('Réglages');
  if (!tactile) bouton.title = T('Réglages (Échap)');
  bouton.setAttribute('aria-haspopup', 'dialog');
  conteneur.append(bouton);

  const dialogue = doc.createElement('dialog');
  dialogue.className = 'nl-dialogue nl-reglages';
  dialogue.setAttribute('aria-labelledby', 'nl-reglages-titre');
  dialogue.setAttribute('aria-modal', 'true');
  dialogue.innerHTML = `<form method="dialog" class="nl-reglages-form">
      <h2 id="nl-reglages-titre" class="nl-titre">${T('Réglages')}</h2>
      <div class="nl-groupes"></div>
      <p class="nl-annonce" role="status" aria-live="polite"></p>
      <p class="nl-actions">
        <button type="button" class="bouton-second nl-commandes-bouton" data-commandes hidden>${T('Commandes')}</button>
        <button type="button" class="bouton-second" data-retablir>${T('Rétablir')}</button>
        <button type="submit" class="bouton" value="reprendre">${T('Reprendre la visite')}</button>
      </p>
    </form>`;
  const groupes = dialogue.querySelector('.nl-groupes');
  const pour = tactile ? 'tactile' : 'ordinateur';
  for (const g of GROUPES) {
    if (g.vue && !vue) continue;
    const controles = g.controles.filter((c) => !c.pour || c.pour === pour);
    const f = doc.createElement('fieldset');
    f.className = 'nl-groupe';
    const l = doc.createElement('legend');
    l.textContent = T(g.titre);
    f.append(l, ...controles.map((c) => poserControle(doc, c, T)));
    groupes.append(f);
  }
  if (lang === 'en') dialogue.lang = 'en';
  doc.body.append(dialogue);
  const champs = [...dialogue.querySelectorAll('input[data-cle]')];
  const annonce = dialogue.querySelector('.nl-annonce');

  // les contrôles suivent le magasin (le curseur du téléphone peut changer la sensibilité pendant que c'est ouvert)
  const afficher = (v = reglages.valeurs) => {
    for (const i of champs) {
      const val = v[i.dataset.cle];
      if (i.type === 'range') {
        i.value = String(val);
        i.setAttribute('aria-valuetext', pourcent(val));
        const sortie = i.parentElement.querySelector('output');
        if (sortie) sortie.textContent = pourcent(val);
      } else if (i.type === 'checkbox') i.checked = Boolean(val);
      else i.checked = i.value === val;
    }
  };
  const lireChamp = (i) => (i.type === 'range' ? Number(i.value) : i.type === 'checkbox' ? i.checked : i.value);
  dialogue.addEventListener('input', (e) => {
    const i = e.target;
    if (!i?.dataset?.cle || (i.type === 'radio' && !i.checked)) return;
    reglages.definir(i.dataset.cle, lireChamp(i));
  });
  // les cases et les boutons radio ne lancent pas toujours « input » : « change » les rattrape
  dialogue.addEventListener('change', (e) => {
    const i = e.target;
    if (i?.dataset?.cle && i.type !== 'range' && (i.type !== 'radio' || i.checked)) reglages.definir(i.dataset.cle, lireChamp(i));
  });
  const desabonner = reglages.surChangement((v, cle) => {
    afficher(v);
    const phrase = annonceDe(cle, v[cle], lang);
    if (phrase && dialogue.open) annonce.textContent = phrase;
  });
  dialogue.querySelector('[data-retablir]').addEventListener('click', () => reglages.retablir());
  // « Commandes » : la carte des touches, à la place des Réglages (seul accès au doigt, sans clavier)
  const commandes = dialogue.querySelector('[data-commandes]');
  if (typeof surCommandes === 'function') {
    commandes.hidden = false;
    commandes.addEventListener('click', () => {
      fermer();
      surCommandes();
    });
  }
  dialogue.addEventListener('keydown', (e) => e.stopPropagation());

  const ouvert = () => Boolean(dialogue.open);
  const ouvrir = () => {
    if (ouvert()) return false;
    if (doc.pointerLockElement) doc.exitPointerLock?.();
    afficher();
    annonce.textContent = '';
    if (typeof dialogue.showModal === 'function') dialogue.showModal();
    else dialogue.setAttribute('open', '');
    return true;
  };
  const fermer = () => {
    if (!ouvert()) return false;
    if (typeof dialogue.close === 'function') dialogue.close();
    else dialogue.removeAttribute('open');
    return true;
  };
  // « Reprendre la visite » : ce clic est le geste qui rend la souris au jeu
  dialogue.querySelector('[value="reprendre"]').addEventListener('click', () => {
    if (!tactile) {
      try {
        canvas?.requestPointerLock?.()?.catch?.(() => {});
      } catch {
        // refusé : un clic sur la scène la reprendra
      }
    }
  });
  bouton.addEventListener('click', () => (ouvert() ? fermer() : ouvrir()));

  // Échap, souris déjà libre, quand rien d'autre ne le prend (s'asseoir, guide, panneau ouvert) : on ouvre au
  // relâchement, pour que la fenêtre ne reçoive pas la touche qui l'ouvre. Le moteur marque l'appui qui lui a servi
  // (preventDefault : guide refusé, visiteur relevé) : on le relit au relâchement, après son tour.
  let echap = null;
  const bas = (e) => {
    if (e.key !== 'Escape') return;
    echap = { libre: !doc.pointerLockElement && !ouvert() && !occupe(), appui: e };
  };
  const haut = (e) => {
    if (e.key !== 'Escape') return;
    const avant = echap;
    echap = null;
    if (avant?.libre && !avant.appui.defaultPrevented && !doc.pointerLockElement && !ouvert()) ouvrir();
  };
  const fenetre = doc.defaultView ?? globalThis.window;
  fenetre?.addEventListener('keydown', bas, true);
  fenetre?.addEventListener('keyup', haut, true);

  return {
    bouton,
    dialogue,
    ouvrir,
    fermer,
    afficher,
    get ouvert() {
      return ouvert();
    },
    demonter() {
      desabonner();
      fenetre?.removeEventListener('keydown', bas, true);
      fenetre?.removeEventListener('keyup', haut, true);
      fermer();
      bouton.remove();
      dialogue.remove();
    },
  };
}
