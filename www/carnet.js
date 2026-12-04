// L'affichage du carnet de visite : un panneau discret dans l'en-tête (« Carnet 3 / 15 »),
// et une annonce brève quand un succès se débloque. L'annonce passe aussi par la région
// vivante de la page (#annonce), pour le lecteur d'écran.
import { SUCCES } from './succes.js';
import { langueDe, texte } from './langue.js';

export const DUREE_ANNONCE = 4000;

// Le titre et la description d'un succès, dans la langue de l'interface.
export const libelleSucces = (s, lang = 'fr') => (lang === 'en'
  ? { titre: s.titreEn ?? s.titre, description: s.descriptionEn ?? s.description }
  : { titre: s.titre, description: s.description });

const unite = (jetons, lang) => texte(jetons > 1 ? 'jetons' : 'jeton', lang);

export function texteSucces({ id, titre, jetons }, lang = 'fr') {
  const s = SUCCES.find((x) => x.id === id);
  const nom = s ? libelleSucces(s, lang).titre : titre;
  return texte('succesBulle', lang, { titre: nom, jetons, unite: unite(jetons, lang) });
}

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
    const lang = langueDe(doc);
    liste.replaceChildren(...SUCCES.map((s) => {
      const { titre: nom, description } = libelleSucces(s, lang);
      const li = doc.createElement('li');
      li.className = 'carnet-succes';
      if (carnet.acquis(s.id)) li.dataset.acquis = '';
      const titre = doc.createElement('strong');
      titre.textContent = nom;
      const detail = doc.createElement('span');
      detail.textContent = `${description} +${s.jetons} ${unite(s.jetons, lang)}.`;
      li.append(titre, ' ', detail);
      return li;
    }));
  }

  function surDeblocage(e) {
    afficher();
    const message = texteSucces(e.detail, langueDe(doc));
    if (annonce) annonce.textContent = message;
    if (!bulle) return;
    bulle.textContent = message;
    bulle.hidden = false;
    const moi = ++minuteur;
    planifier(() => { if (moi === minuteur) bulle.hidden = true; }, DUREE_ANNONCE);
  }

  doc.addEventListener('succes-debloque', surDeblocage);
  doc.addEventListener('langue-changee', afficher);
  afficher();
  return { afficher, arreter: () => doc.removeEventListener('succes-debloque', surDeblocage) };
}
