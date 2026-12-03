// La page des crédits, rendue depuis les données : chaque visuel d'œuvre, chaque
// source de fait et chaque police y figure dès qu'il entre dans le musée.
import { dateLongue, esc, typo } from './visite.js';

// Les images du site qui ne sont pas des œuvres.
export const IMAGES_DU_SITE = [
  { titre: 'Le hall du musée, la nuit', credit: 'Image générée, direction artistique de Nuit Lucide', remarque: 'Accueil et planche de style' },
  { titre: 'La bande-annonce (vidéo de 47 secondes)', credit: 'Musique et voix générées, direction artistique de Nuit Lucide', remarque: 'Accueil ; plans filmés dans le musée et sur le site' },
];

export const POLICES = [
  { nom: 'Commissioner', auteur: 'Kostas Bartsokas', url: 'https://github.com/kosbarts/Commissioner' },
  { nom: 'Atkinson Hyperlegible Next', auteur: 'Braille Institute of America', url: 'https://github.com/googlefonts/atkinson-hyperlegible-next' },
];

// Une photo libre est recadrée et compressée (mention exigée par les licences CC BY-SA) ;
// une œuvre réelle sans photo parlante est montrée par un objet évocateur généré.
export const natureVisuel = (o) => (/générée/i.test(o.credit ?? '') ? 'Objet évocateur, image générée' : 'Photographie recadrée en 4:3 et compressée');

const lien = (url, texte) => (url ? `<a href="${esc(url)}">${typo(texte)}</a>` : typo(texte));

export function renderCredits(musee) {
  const images = musee.oeuvres.filter((o) => o.visuel);
  const lignesImages = [
    ...images.map((o) => `<tr><th scope="row"><a href="/visite#oeuvre-${esc(o.id)}">${typo(o.titre)}</a></th><td>${lien(o.creditUrl, o.credit)}</td><td>${o.type === 'futur' ? 'Souvenir du futur&nbsp;: l’objet n’existe pas encore' : natureVisuel(o)}</td></tr>`),
    ...IMAGES_DU_SITE.map((i) => `<tr><th scope="row">${typo(i.titre)}</th><td>${typo(i.credit)}</td><td>${typo(i.remarque)}</td></tr>`),
  ].join('\n');
  const sources = musee.oeuvres
    .filter((o) => o.type === 'reelle')
    .sort((a, b) => a.annee - b.annee)
    .map((o) => `<li><a href="/visite#oeuvre-${esc(o.id)}">${typo(o.titre)}</a> (${esc(o.annee)})&nbsp;: ${lien(o.source, o.sourceNom)}, consultée le ${dateLongue(o.sourceDate)}.</li>`)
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
</head>
<body class="page-texte">
<a class="skip" href="#contenu">Aller au contenu</a>
<header><a class="marque" href="/">Nuit Lucide</a></header>
<main id="contenu">
<h1>Crédits</h1>
<p class="chapeau">Chaque image, chaque police et chaque fait du musée a un auteur. Les voici.</p>
<h2>Images</h2>
<p>${images.length} visuels d’œuvres. Les photographies sont sous licence libre&nbsp;; les objets du futur sont des images générées, puisqu’ils n’existent pas encore.</p>
<div class="tableau" role="region" aria-label="Crédits des images" tabindex="0">
<table class="credits">
<thead><tr><th scope="col">Œuvre</th><th scope="col">Auteur et licence</th><th scope="col">Nature</th></tr></thead>
<tbody>
${lignesImages}
</tbody>
</table>
</div>
<h2>Sources des faits</h2>
<p>Chaque œuvre réelle renvoie à sa source, relue à la date indiquée.</p>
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
