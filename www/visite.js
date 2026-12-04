// Visite sans 3D : la page est déjà complète sans script. Ici, on ajoute la lampe
// (elle suit le pointeur, le doigt ou le focus), le compteur des souvenirs réveillés,
// le bouton « Tout éclairer », les lucioles, les visites guidées et le guide dans sa salle.
import { creerLampe, mouvementReduit } from './lampe.js';
import { creerCaisse, ecouterReveils } from './jetons.js';
import { creerLucioles } from './lucioles.js';
import { ecouterCode } from './code.js';
import { monterCarnet, suivreVisite } from './carnet.js';
import { creerCarnet } from './succes.js';
import { creerVisiteGuidee } from './visite-guidee.js';
import { brancherLangue } from './langue.js';
import { brancherEcoutes } from './ecoute.js';

// Signale le réveil au compteur collectif du musée (sans bloquer la visite).
export const signaler = (id, envoi = globalThis.fetch) =>
  envoi?.('/api/souvenirs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) })
    .catch(() => {});

export function brancherVisite(doc = document, { envoyer = signaler, chargerGuide = () => import('./assistant.js'), caisse = creerCaisse(), carnet = creerCarnet(undefined, { caisse, cible: doc }) } = {}) {
  const main = doc.getElementById('visite');
  let lucioles = null;
  const lampe = creerLampe(main, { rayon: 220, surDeplacement: (x, y, allumee) => lucioles?.eclairer(x, y, allumee) });
  // Les 20 Nuits réunies : il est 16:39, tout le musée s'allume.
  // Chaque luciole retrouvée pour la première fois rapporte aussi un jeton.
  lucioles = creerLucioles(doc, {
    surFinal: () => {
      lampe.toutEclairer();
      carnet.debloquer('vingt-nuits');
    },
    surTrouvee: (annee) => {
      caisse.luciole(annee);
      carnet.debloquer('premiere-luciole');
    },
  });
  // Chaque souvenir réveillé pour la première fois rapporte un jeton pour la machine.
  ecouterReveils(main, caisse);
  // La langue de l'interface : la même préférence que sur l'accueil.
  brancherLangue(doc);
  // L'audiodescription de chaque œuvre, jouée seulement à la demande.
  const ecoutes = brancherEcoutes(doc);
  // Le carnet de visite : ses succès, son panneau dans l'en-tête et sa bulle.
  suivreVisite(doc, carnet, caisse);
  monterCarnet(doc, carnet);
  const nombre = doc.getElementById('compteur-nombre');
  const annonce = doc.getElementById('annonce');
  let reveilles = 0;

  main.addEventListener('souvenir-reveille', (e) => {
    reveilles += 1;
    nombre.textContent = String(reveilles);
    nombre.setAttribute('data-monte', '');
    setTimeout(() => nombre.removeAttribute('data-monte'), 0);
    if (e.detail?.id) void envoyer(e.detail.id);
  });

  const toutEclairer = () => {
    lampe.toutEclairer();
    annonce.textContent = `Tout le musée est éclairé : ${reveilles} souvenirs réveillés.`;
  };
  doc.getElementById('tout-eclairer').addEventListener('click', toutEclairer);
  // « Ouvert de 16 h 39 à 8 h 01 » : taper 1639 allume tout, ici aussi.
  ecouterCode(doc, '1639', toutEclairer);

  // Un lien direct vers une œuvre (/visite#oeuvre-…) l'amène sous la lampe.
  const cible = doc.location?.hash?.startsWith('#oeuvre-') ? doc.getElementById(doc.location.hash.slice(1)) : null;
  cible?.focus();

  const guide = doc.getElementById('guide');
  const guideMonte = guide
    ? chargerGuide().then((m) => m.monterAssistant(guide)).catch(() => { guide.textContent = 'Le guide dort. Reviens dans un instant.'; })
    : Promise.resolve();

  // Les visites guidées : le gardien braque sa lampe d'œuvre en œuvre.
  const visiteGuidee = doc.getElementById('guide-visite') ? creerVisiteGuidee(doc, { lampe, reduit: mouvementReduit() }) : null;

  return { lampe, lucioles, guideMonte, caisse, carnet, visiteGuidee, ecoutes, get reveilles() { return reveilles; } };
}

if (globalThis.document?.body?.classList.contains('page-visite')) brancherVisite();
