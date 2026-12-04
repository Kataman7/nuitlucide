// L'affichage du carnet de visite : un panneau discret dans l'en-tête (« Carnet 3 / 15 »),
// et une annonce brève quand un succès se débloque. L'annonce passe aussi par la région
// vivante de la page (#annonce), pour le lecteur d'écran.
import { SUCCES } from './succes.js';

export const DUREE_ANNONCE = 4000;

export const texteSucces = ({ titre, jetons }) => `Succès : ${titre}, +${jetons} jeton${jetons > 1 ? 's' : ''}.`;

// Les succès de la visite sans 3D : réveils (premier, salle entière, musée entier), histoires
// vraies et curiosités dépliées, visites guidées finies. Les réveils sont lus dans la caisse,
// qui se souvient d'une visite à l'autre.
export function suivreVisite(doc, carnet, caisse) {
  const main = doc.getElementById('visite') ?? doc;
  const tousReveilles = (racine) => {
    const ids = [...racine.querySelectorAll('[data-reveil]')].map((el) => el.dataset.reveil);
    const faits = new Set(caisse.reveilles);
    return ids.length > 0 && ids.every((id) => faits.has(id));
  };
  main.addEventListener('souvenir-reveille', (e) => {
    if (!e.detail?.id) return;
    carnet.debloquer('premier-reveil');
    const salle = e.target.closest?.('.visite-salle');
    if (salle && tousReveilles(salle)) carnet.debloquer('salle-entiere');
    if (tousReveilles(main)) carnet.debloquer('tout-le-musee');
  });
  // « toggle » ne remonte pas : on l'écoute à la capture.
  doc.addEventListener('toggle', (e) => {
    if (!e.target.open) return;
    if (e.target.matches?.('.racine-histoire')) carnet.debloquer('histoire-vraie');
    if (e.target.matches?.('.curiosite')) carnet.debloquer('curiosite');
  }, true);
  doc.addEventListener('visite-guidee-finie', (e) => carnet.visiteFinie(e.detail?.id));
}

export function monterCarnet(doc, carnet, { planifier = (fn, ms) => setTimeout(fn, ms) } = {}) {
  const panneau = doc.getElementById('carnet');
  const nombre = doc.getElementById('carnet-nombre');
  const liste = doc.getElementById('carnet-liste');
  const bulle = doc.getElementById('carnet-bulle');
  const annonce = doc.getElementById('annonce');
  let minuteur = 0;

  function afficher() {
    if (!panneau) return;
    panneau.hidden = false;
    nombre.textContent = String(carnet.debloques.length);
    const total = doc.getElementById('carnet-total');
    if (total) total.textContent = String(SUCCES.length);
    liste.replaceChildren(...SUCCES.map((s) => {
      const li = doc.createElement('li');
      li.className = 'carnet-succes';
      if (carnet.acquis(s.id)) li.dataset.acquis = '';
      const titre = doc.createElement('strong');
      titre.textContent = s.titre;
      const detail = doc.createElement('span');
      detail.textContent = `${s.description} +${s.jetons} jeton${s.jetons > 1 ? 's' : ''}.`;
      li.append(titre, ' ', detail);
      return li;
    }));
  }

  function surDeblocage(e) {
    afficher();
    const texte = texteSucces(e.detail);
    if (annonce) annonce.textContent = texte;
    if (!bulle) return;
    bulle.textContent = texte;
    bulle.hidden = false;
    const moi = ++minuteur;
    planifier(() => { if (moi === minuteur) bulle.hidden = true; }, DUREE_ANNONCE);
  }

  doc.addEventListener('succes-debloque', surDeblocage);
  afficher();
  return { afficher, arreter: () => doc.removeEventListener('succes-debloque', surDeblocage) };
}
