// L'audiodescription dans la visite sans 3D : chaque lien « Écouter » devient un bouton
// lecture et pause. Le son n'est chargé qu'au clic (preload none), une seule piste joue à
// la fois, et rien ne démarre tout seul.
import { langueDe, texte } from './langue.js';

export function brancherEcoutes(doc = document, { creerAudio = (url) => new Audio(url) } = {}) {
  let audio = null;
  let lien = null;

  const libeller = (el, enLecture) => {
    el.textContent = texte(enLecture ? 'mettrePause' : 'ecouter', langueDe(doc));
    el.setAttribute('aria-pressed', String(enLecture));
  };

  function arreter() {
    if (!audio || audio.paused) return;
    audio.pause();
    libeller(lien, false);
  }

  function ecouter(el) {
    if (lien === el && audio && !audio.paused) {
      arreter();
      return;
    }
    arreter();
    if (lien !== el) {
      audio = creerAudio(el.dataset.audio);
      audio.preload = 'none';
      audio.addEventListener('ended', () => libeller(el, false));
      lien = el;
    }
    libeller(el, true);
    Promise.resolve(audio.play()).catch(() => libeller(el, false));
  }

  for (const el of doc.querySelectorAll('[data-audio]')) {
    el.setAttribute('role', 'button');
    el.setAttribute('aria-pressed', 'false');
    el.addEventListener('click', (e) => {
      e.preventDefault();
      ecouter(el);
    });
    // Un lien qui joue le rôle d'un bouton répond aussi à la barre d'espace.
    el.addEventListener('keydown', (e) => {
      if (e.key !== ' ') return;
      e.preventDefault();
      ecouter(el);
    });
  }
  doc.addEventListener('langue-changee', () => {
    for (const el of doc.querySelectorAll('[data-audio]')) libeller(el, el === lien && audio && !audio.paused);
  });
  return { ecouter, arreter, get lecture() { return lien?.dataset.audio ?? null; } };
}
