// Mentions légales et confidentialité, rendues depuis src/data/site.json : l'éditeur, le
// contact et les hébergeurs sont écrits une seule fois. Chaque ligne décrit ce que le code
// fait vraiment (src/analytics, src/logs, src/mcp, src/labo, www/*.js).
import { dateLongue, esc, typo } from './visite.js';

// email_off : le CDN laisse l'adresse lisible au lieu de la masquer par un script.
const mailto = (site) => `<!--email_off--><a href="mailto:${esc(site.contact)}">${esc(site.contact)}</a><!--/email_off-->`;

function page(site, { titre, description, corps }) {
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titre)} · ${esc(site.nom)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#0b0f18">
<link rel="stylesheet" href="/styles.css">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
</head>
<body class="page-texte">
<a class="skip" href="#contenu">Aller au contenu</a>
<header><a class="marque" href="/">${esc(site.nom)}</a></header>
<main id="contenu">
${corps}
</main>
<footer><a href="/">Accueil</a> · <a href="/visite">Visite sans 3D</a> · <a href="/credits">Crédits</a> · <a href="/mentions-legales">Mentions légales</a> · <a href="/confidentialite">Confidentialité</a></footer>
</body>
</html>`;
}

function hebergeur(h) {
  const tel = h.telephone ? `, ${esc(h.telephone)}` : '';
  return `<li><strong>${typo(h.role)}</strong>&nbsp;: ${typo(h.nom)}, ${typo(h.adresse)}${tel}. ${typo(`Lieu : ${h.lieu}.`)}</li>`;
}

export function renderMentions(site) {
  return page(site, {
    titre: 'Mentions légales',
    description: `Éditeur, directeur de la publication, contact et hébergeurs du site ${site.nom}.`,
    corps: `<h1>Mentions légales</h1>
<p class="chapeau">${typo(`${site.nom} est le musée des réussites de l’Humanité, de 2026 à 2046, construit pendant la Nuit de l’Info 2026.`)}</p>
<h2>Éditeur</h2>
<p>${typo(site.editeur)}.</p>
<p>Directeur de la publication&nbsp;: ${typo(site.directeur)}.</p>
<p>Contact&nbsp;: ${mailto(site)}.</p>
<h2>Hébergement</h2>
<ul>
${site.hebergeurs.map(hebergeur).join('\n')}
</ul>
<p>${typo(`Les médias lourds du musée en 3D sont servis depuis ${site.medias}, notre propre domaine, stocké chez Cloudflare.`)}</p>
<h2>Propriété intellectuelle</h2>
<p>Le code source du site est public&nbsp;: <a href="${esc(site.depot)}">${esc(site.depot.replace('https://', ''))}</a>. Les textes des cartels sont écrits par l’équipe. Les auteurs et licences des images, des polices et des sources sont sur la page <a href="/credits">Crédits</a>.</p>
<h2>Données personnelles</h2>
<p>Voir la page <a href="/confidentialite">Confidentialité</a>.</p>`,
  });
}

// Chaque ligne : [traitement, données, finalité, base légale, durée].
export const TRAITEMENTS = [
  ['Mesure d’audience', 'Le nombre de pages vues par jour et par page. Ni adresse IP, ni identifiant, ni cookie ; les robots ne sont pas comptés.', 'Connaître la fréquentation', 'Intérêt légitime (RGPD, art. 6.1.f)', '395 jours'],
  ['Journal technique', 'Date, adresse de la page, code de réponse, durée et message d’erreur éventuel. Aucune adresse IP.', 'Corriger les pannes', 'Intérêt légitime', 'En mémoire du serveur : les 1 000 dernières entrées, effacées à chaque redémarrage'],
  ['Le guide (assistant)', 'La question tapée et les 6 derniers messages de la conversation ; dans le musée en 3D, aussi l’identifiant de l’œuvre éclairée. L’adresse IP sert, en mémoire seulement, à limiter le nombre de questions ; elle n’est pas enregistrée.', 'Répondre en consultant le musée', 'Intérêt légitime, à la demande du visiteur', 'Rien chez nous ; chez Anthropic, selon sa politique de conservation'],
  ['Visites composées par le guide ou un assistant', 'La liste des œuvres choisies, un titre pris dans une liste fixe, la date et un code. Elles sont publiques, à l’adresse /parcours/ suivie de leur code. Aucune donnée personnelle ; l’adresse IP sert, en mémoire seulement, à limiter le débit, elle n’est pas enregistrée.', 'Partager une visite du musée', 'Intérêt légitime, à la demande du visiteur', 'Les 500 visites les plus récentes'],
  ['Vérification anti-robots du guide', 'Signaux techniques du navigateur et adresse IP, traités par Cloudflare (Turnstile) le temps de la vérification, et seulement quand vous utilisez le guide (un clic dans son champ ou une question). Le jeton obtenu sert une fois ; nous ne le gardons pas. Si la vérification n’a pas lieu, le guide répond quand même.', 'Garder les questions gratuites du guide aux visiteurs humains', 'Intérêt légitime (sécurité du service)', 'Le temps de la vérification'],
  ['Compteur des souvenirs réveillés', 'Le nombre de réveils de chaque œuvre, sans lien avec une personne. L’adresse IP sert, en mémoire seulement, à ne compter qu’une fois la même œuvre par visiteur et par 10 minutes.', 'Afficher les souvenirs réveillés par les visiteurs', 'Intérêt légitime', 'Les totaux restent ; l’adresse IP n’est jamais écrite'],
  ['Décisions du labo de vérification', 'Le choix (accepter la correction ou laisser l’anomalie) et le motif écrit. Ils sont publics et consultables par tous ; aucune adresse IP n’est enregistrée avec eux. N’écrivez pas de données personnelles dans un motif.', 'Garder la trace des vérifications', 'Intérêt légitime, à la demande du visiteur', 'Tant que le site est en ligne'],
  ['Musée partagé (plusieurs visiteurs en 3D)', 'Pendant la visite en 3D : votre position, votre orientation et l’état de votre lampe, envoyés aux autres visiteurs du même musée partagé (12 au plus) par un serveur de Cloudflare en Europe. Pas de compte ni de pseudo : un nom de luciole tiré au hasard à chaque visite. Aucun texte libre, seulement quatre signes fixes. Rien n’est enregistré ; sans connexion, le musée se visite seul.', 'Voir les autres visiteurs et réveiller des œuvres ensemble', 'Intérêt légitime, à la demande du visiteur', 'Le temps de la visite : tout est effacé dès que vous quittez la page'],
  ['Exposition « Ton souvenir du futur »', 'Les quatre choix faits dans des listes fermées (domaine, porteurs, réussite, année), sans aucun texte libre. Le cartel écrit à partir de ces choix, son numéro et sa date sont publiés au mur de la baie, dans le musée en 3D. L’adresse IP sert, en mémoire seulement, à régler le rythme ; elle n’est pas enregistrée.', 'Exposer le souvenir imaginé par le visiteur', 'Intérêt légitime, à la demande du visiteur', 'Les 60 derniers cartels'],
  ['Manette (téléphone)', 'L’inclinaison du téléphone et les appuis sur ses boutons, relayés en direct vers l’écran associé. Rien n’est enregistré.', 'Faire fonctionner la manette', 'Intérêt légitime, à la demande du visiteur', 'Durée de la connexion'],
];

export function renderConfidentialite(site) {
  const lignes = TRAITEMENTS.map(([t, d, f, b, du]) => `<tr><th scope="row">${typo(t)}</th><td>${typo(d)}</td><td>${typo(f)}</td><td>${typo(b)}</td><td>${typo(du)}</td></tr>`).join('\n');
  return page(site, {
    titre: 'Confidentialité',
    description: `Ce que le site ${site.nom} fait vraiment des données : aucun cookie, aucun compte, aucun traceur.`,
    corps: `<h1>Confidentialité</h1>
<p class="chapeau">Le musée ne vous suit pas&nbsp;: aucun cookie, aucun compte, aucun traceur. Voici, traitement par traitement, ce que le site fait vraiment.</p>
<p class="cartel-mentions">Mise à jour le ${dateLongue(site.miseAJour)}.</p>
<h2>Responsable du traitement</h2>
<p>${typo(site.editeur)}. Contact&nbsp;: ${mailto(site)}.</p>
<h2>Ce que le site traite</h2>
<div class="tableau" role="region" aria-label="Traitements de données" tabindex="0">
<table class="credits">
<thead><tr><th scope="col">Traitement</th><th scope="col">Données</th><th scope="col">Finalité</th><th scope="col">Base légale</th><th scope="col">Durée</th></tr></thead>
<tbody>
${lignes}
</tbody>
</table>
</div>
<h2>Ce qui reste dans votre navigateur</h2>
<p>Aucun cookie. Le site range dans votre navigateur, et nulle part ailleurs&nbsp;: votre langue, vos jetons et votre album de la machine à souvenirs, les souvenirs déjà réveillés, les lucioles trouvées, et le fait d’avoir vu l’intro. Une copie des pages visitées est aussi gardée pour que le musée s’ouvre hors ligne. Ce stockage sert uniquement aux fonctions que vous utilisez (loi Informatique et Libertés, art.&nbsp;82)&nbsp;: il ne demande pas de consentement, et vous l’effacez en vidant les données du site dans votre navigateur.</p>
<h2>Destinataires et sous-traitants</h2>
<ul>
<li><strong>OVH SAS</strong> héberge le serveur, au Canada, pays reconnu adéquat par la Commission européenne.</li>
<li><strong>Cloudflare, Inc.</strong> diffuse le site depuis ses serveurs les plus proches (en Europe pour un visiteur européen), sert les médias (${esc(site.medias)}, notre propre domaine) et relaie la manette. Il vérifie aussi, avec Turnstile, qu’une question posée au guide vient d’un humain. Comme tout réseau de diffusion, il voit passer l’adresse IP de chaque requête.</li>
<li><strong>Anthropic, PBC</strong> reçoit les questions posées au guide et les choix de « Ton souvenir du futur » pour écrire les réponses et les cartels (modèle Claude). N’y écrivez pas de données personnelles.</li>
</ul>
<p>Les transferts vers les États-Unis sont encadrés par les clauses contractuelles types de la Commission européenne que ces fournisseurs appliquent. Les polices et les scripts sont servis par le site lui-même&nbsp;: aucune requête vers Google Fonts, un CDN de scripts ou un réseau social. Une seule exception, quand vous utilisez le guide et jamais avant&nbsp;: le script de vérification de Cloudflare, chargé depuis challenges.cloudflare.com. Aucune donnée n’est vendue, aucune publicité.</p>
<h2>Vos droits</h2>
<p>Accès, rectification, effacement, limitation, opposition&nbsp;: écrivez à ${mailto(site)}. La plupart des données ci-dessus ne sont liées à personne&nbsp;; pour un motif laissé au labo, indiquez sa date et son texte, et nous le retirons. Vous pouvez aussi saisir la CNIL (<a href="https://www.cnil.fr">cnil.fr</a>).</p>`,
  });
}
