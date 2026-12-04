// La page des crédits, rendue depuis les données : chaque visuel d'œuvre, chaque
// source de fait et chaque police y figure dès qu'il entre dans le musée.
import { dateLongue, esc, typo } from './visite.js';

// Les images du site qui ne sont pas des œuvres.
export const IMAGES_DU_SITE = [
  { titre: 'Le hall du musée, la nuit', credit: 'Image générée, direction artistique de Nuit Lucide', remarque: 'Accueil et planche de style' },
  { titre: 'La bande-annonce (vidéo de 47 secondes)', credit: 'Musique et voix générées, direction artistique de Nuit Lucide', remarque: 'Accueil ; plans filmés dans le musée et sur le site' },
  { titre: 'La Terre de jour, vue de la baie (Blue Marble Next Generation, topographie et bathymétrie)', credit: 'Reto Stöckli, NASA Earth Observatory, modifiée par NordNordWest, domaine public', url: 'https://commons.wikimedia.org/wiki/File:Blue_Marble_Next_Generation_%2B_topography_%2B_bathymetry.jpg', remarque: 'Musée en 3D, baie d’observation ; réduite, cicatrices et nuages ajoutés à l’affichage' },
  { titre: 'Les lumières des villes, vues de la baie (Earth’s City Lights, DMSP 1994-1995)', credit: 'Données : Marc Imhoff (NASA GSFC) et Christopher Elvidge (NOAA NGDC) ; image : Craig Mayhew et Robert Simmon (NASA GSFC), domaine public', url: 'https://commons.wikimedia.org/wiki/File:Earth%27s_City_Lights_by_DMSP,_1994-1995_(large).jpg', remarque: 'Musée en 3D, baie d’observation ; réduite, en niveaux de gris' },
  { titre: 'Le ciel de la station : la Voie lactée (panorama eso0932a)', credit: 'ESO/S. Brunier, CC BY 4.0', url: 'https://www.eso.org/public/images/eso0932a/', remarque: 'Musée en 3D, ciel de la station (verrière du hall et vitre de la baie) ; assombri et converti en KTX2 4096 × 2048' },
  { titre: 'La voix du croupier', credit: 'Voix générées, direction artistique de Nuit Lucide', remarque: 'Salle de jeu des souvenirs, musée en 3D' },
  { titre: 'Les sons du casino (levier, rouleaux, jackpot, cartes, jetons)', credit: 'Sons synthétisés par l’équipe de Nuit Lucide', remarque: 'Salle de jeu des souvenirs, musée en 3D' },
  { titre: 'Les objets 3D du casino (croupier automate et automates du poker, machine à sous, tables de blackjack et de poker, tabouret)', credit: 'Modélisés par script Blender, direction artistique de Nuit Lucide', remarque: 'Salle de jeu des souvenirs, musée en 3D' },
];

export const POLICES = [
  { nom: 'Commissioner', auteur: 'Kostas Bartsokas', url: 'https://github.com/kosbarts/Commissioner' },
  { nom: 'Atkinson Hyperlegible Next', auteur: 'Braille Institute of America', url: 'https://github.com/googlefonts/atkinson-hyperlegible-next' },
];

// Une photo libre est recadrée et compressée (mention exigée par les licences CC BY-SA) ;
// une œuvre réelle sans photo parlante est montrée par un objet évocateur généré.
export const natureVisuel = (o) => (/générée/i.test(o.credit ?? '') ? 'Objet évocateur, image générée' : 'Photographie recadrée en 4:3 et compressée');

const lien = (url, texte) => (url ? `<a href="${esc(url)}">${typo(texte)}</a>` : typo(texte));

// Une ligne par image : celle de l'œuvre (un objet du futur, généré), puis celle de sa
// racine (la réussite réelle d'aujourd'hui, souvent une photographie libre).
function lignesImagesDe(o) {
  const ancre = `<a href="/visite#oeuvre-${esc(o.id)}">${typo(o.titre)}</a>`;
  const lignes = [];
  if (o.visuel) lignes.push(`<tr><th scope="row">${ancre}</th><td>${lien(o.creditUrl, o.credit)}</td><td>Souvenir du futur&nbsp;: l’objet n’existe pas encore</td></tr>`);
  const r = o.racine;
  if (r?.visuel) lignes.push(`<tr><th scope="row">${typo(r.titre)}, racine de ${ancre}</th><td>${lien(r.creditUrl, r.credit)}</td><td>${natureVisuel(r)}</td></tr>`);
  return lignes;
}

export function renderCredits(musee) {
  const parOeuvre = musee.oeuvres.flatMap(lignesImagesDe);
  const lignesImages = [
    ...parOeuvre,
    ...IMAGES_DU_SITE.map((i) => `<tr><th scope="row">${typo(i.titre)}</th><td>${lien(i.url, i.credit)}</td><td>${typo(i.remarque)}</td></tr>`),
  ].join('\n');
  const sources = musee.oeuvres
    .filter((o) => o.racine)
    .sort((a, b) => a.racine.annee - b.racine.annee)
    .map(({ id, titre, racine: r }) => `<li>${typo(r.titre)} (${esc(r.annee)}), racine de <a href="/visite#oeuvre-${esc(id)}">${typo(titre)}</a>&nbsp;: ${lien(r.source, r.sourceNom)}, consultée le ${dateLongue(r.sourceDate)}.</li>`)
    .join('\n');
  const polices = POLICES.map((p) => `<li><a href="${esc(p.url)}">${typo(p.nom)}</a>, de ${typo(p.auteur)}, sous licence SIL Open Font License 1.1.</li>`).join('\n');

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Crédits · Nuit Lucide</title>
<meta name="description" content="Les auteurs, licences et sources des images, des polices et des faits exposés dans Nuit Lucide.">
<meta name="theme-color" content="#0b0f18">
<link rel="stylesheet" href="/styles.css">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
</head>
<body class="page-texte">
<a class="skip" href="#contenu">Aller au contenu</a>
<header><a class="marque" href="/">Nuit Lucide</a></header>
<main id="contenu">
<h1>Crédits</h1>
<p class="chapeau">Chaque image, chaque police et chaque fait du musée a un auteur. Les voici.</p>
<h2>Images, sons et objets 3D</h2>
<p>${parOeuvre.length} visuels d’œuvres et de leurs racines. Les photographies sont sous licence libre&nbsp;; les objets du futur sont des images générées, puisqu’ils n’existent pas encore.</p>
<div class="tableau" role="region" aria-label="Crédits des images" tabindex="0">
<table class="credits">
<thead><tr><th scope="col">Œuvre</th><th scope="col">Auteur et licence</th><th scope="col">Nature</th></tr></thead>
<tbody>
${lignesImages}
</tbody>
</table>
</div>
<h2>Sources des faits</h2>
<p>Chaque souvenir du futur né d’une réussite réelle renvoie à la source de sa racine, relue à la date indiquée.</p>
<ul class="credits-sources">
${sources}
</ul>
<h2>Polices</h2>
<ul>
${polices}
</ul>
<p>Les polices sont servies par notre propre serveur&nbsp;: aucune requête vers un service tiers.</p>
</main>
<footer><a href="/">Accueil</a> · <a href="/visite">Visite sans 3D</a> · <a href="/mentions-legales">Mentions légales</a> · <a href="/confidentialite">Confidentialité</a> · <a href="/planche">Planche de style</a></footer>
</body>
</html>`;
}
