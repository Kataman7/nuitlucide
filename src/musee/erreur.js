// La page 404 du musée : ce souvenir s'est effacé, et la machine s'est arrêtée sur rien.
export function render404() {
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ce souvenir s’est effacé · Nuit Lucide</title>
<meta name="robots" content="noindex">
<meta name="theme-color" content="#06080d">
<link rel="stylesheet" href="/styles.css">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
</head>
<body class="page-404">
<main class="perdu">
<div class="rouleaux perdu-rouleaux" aria-hidden="true">
<div class="rouleau-fenetre"><span class="rouleau-case">?</span></div>
<div class="rouleau-fenetre"><span class="rouleau-case">?</span></div>
<div class="rouleau-fenetre"><span class="rouleau-case">?</span></div>
</div>
<h1>Ce souvenir s’est effacé.</h1>
<p class="chapeau">La machine s’est arrêtée sur rien. Ça arrive, même à la banque. Rien n’est perdu pour de bon&nbsp;: l’oubli se rejoue à chaque visite.</p>
<p class="perdu-portes"><a class="bouton" href="/">Revenir au hall</a> <a class="bouton-second" href="/visite">Visite sans 3D</a> <a class="bouton-second" href="/machine">Tenter la machine</a></p>
<p class="cartel-mentions">Erreur 404. Le gardien a vérifié deux fois, avec sa lampe.</p>
</main>
</body>
</html>`;
}
