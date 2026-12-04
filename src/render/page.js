// Le gabarit des pages simples composées par le serveur (visites partagées, mur de l'exposition) :
// mêmes styles que le site, un seul titre, un lien d'évitement.
import { esc } from '../musee/visite.js';

export function page(titre, corps) {
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titre)} · Nuit Lucide</title>
<meta name="theme-color" content="#0b0f18">
<link rel="stylesheet" href="/styles.css">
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
