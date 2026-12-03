// La planche de style : chaque composant y fonctionne pour de vrai.
import { creerLampe } from './lampe.js';

// « 12 / 40 » : le chiffre qui monte s'allume un instant, sans défiler.
export function brancherCompteur(zone, nombre, total = 40) {
  let n = 0;
  zone.addEventListener('souvenir-reveille', () => {
    n = Math.min(total, n + 1);
    nombre.textContent = String(n);
    nombre.setAttribute('data-monte', '');
    requestAnimationFrame(() => requestAnimationFrame(() => nombre.removeAttribute('data-monte')));
  });
  return () => n;
}

// L'année s'efface : ses traits s'amincissent, puis disparaissent. Le bouton la rejoue.
export function brancherEffacement(annee, bouton) {
  bouton.addEventListener('click', () => {
    annee.removeAttribute('data-efface');
    void annee.offsetWidth;
    annee.setAttribute('data-efface', '');
  });
}

// Le curseur « réveil » de la typographie : de 0 (endormie) à 100 (réveillée).
export function brancherReveil(curseur, specimen, sortie) {
  const appliquer = () => {
    const v = Number(curseur.value);
    specimen.style.setProperty('--reveil', String(v / 100));
    sortie.textContent = `${Math.round(200 + 4.4 * v)} de graisse, ${v} de flair`;
  };
  curseur.addEventListener('input', appliquer);
  appliquer();
}

export function demarrer(doc = document) {
  const hall = doc.getElementById('hall');
  const lampeHall = creerLampe(hall, { rayon: 220 });
  doc.getElementById('tout-eclairer').addEventListener('click', () => lampeHall.toutEclairer());

  const salle = doc.getElementById('salle-cartels');
  creerLampe(salle);
  brancherCompteur(salle, doc.getElementById('compteur-nombre'));

  brancherEffacement(doc.getElementById('annee'), doc.getElementById('rejouer'));
  brancherReveil(doc.getElementById('reveil'), doc.getElementById('specimen'), doc.getElementById('reveil-valeur'));
}

if (globalThis.document?.getElementById('hall')) demarrer();
