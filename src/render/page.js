// Le gabarit des pages simples composées par le serveur (visites partagées, mur de l'exposition) :
// mêmes styles que le site, un seul titre, un lien d'évitement.
import { esc } from '../musee/visite.js';

const IMAGE = { chemin: '/assets/hall-musee.webp', alt: 'Le hall du musée Nuit Lucide, la nuit, éclairé par une lampe.' };

// La carte montrée quand le lien de la page est partagé (messageries, réseaux).
function carte(titre, { url, description }) {
  if (!url) return '';
  const champs = { title: titre, description, url, image: new URL(IMAGE.chemin, url).href, 'image:alt': IMAGE.alt, site_name: 'Nuit Lucide', type: 'website' };
  return [
    `<meta name="description" content="${esc(description)}">`,
    ...Object.entries(champs).map(([nom, v]) => `<meta property="og:${nom}" content="${esc(v)}">`),
    '<meta name="twitter:card" content="summary_large_image">\n',
  ].join('\n');
}

export function page(titre, corps, partage = {}) {
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titre)} · Nuit Lucide</title>
<meta name="theme-color" content="#0b0f18">
${carte(titre, partage)}<link rel="stylesheet" href="/styles.css">
</head>
<body class="page-texte">
<a class="skip" href="#contenu">Aller au contenu</a>
<header><a class="marque" href="/">Nuit Lucide</a></header>
<main id="contenu">
${corps}
</main>
<footer><a href="/">Accueil</a> · <a href="/visite">Visite sans 3D</a> · <a href="/confidentialite">Confidentialité</a></footer>
</body>
</html>`;
}
