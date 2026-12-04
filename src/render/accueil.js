// L'accueil pour le terminal : « curl -sL https://nuitlucide.fr » raconte le même musée que la
// page web, sur 80 colonnes, à partir des mêmes collections (src/data/musee.js).
import { sansBarreFinale } from './adresse.js';
import { renderPage, wrap, WIDTH } from './terminal.js';

const COLONNE = 8; // « 2031* » puis le texte, aligné sous le titre

// « 2031* Titre », puis la phrase de réveil et, quand elle existe, la racine réelle du souvenir.
export function lignesOeuvre(o, { etoile = true } = {}) {
  const marge = ' '.repeat(COLONNE);
  const largeur = WIDTH - COLONNE;
  const [titre, ...suite] = wrap(o.titre, largeur);
  const annee = `${o.annee}${etoile && o.type === 'futur' ? '*' : ''}`.padEnd(5);
  const { racine } = o;
  const ne = racine?.titre ? wrap(`Né d’un fait réel : ${racine.titre}${racine.annee ? ` (${racine.annee})` : ''}.`, largeur) : [];
  return [`  ${annee} ${titre}`, ...[...suite, ...wrap(o.resume, largeur), ...ne].map((l) => marge + l)];
}

// Les commandes sont coupées à la main avec « \ » : elles restent copiables telles quelles.
const branchement = (adresse) => [
  'Avec Claude Code :',
  '  claude mcp add --transport http nuit-lucide \\',
  `    ${adresse}/mcp`,
  '',
  'Avec un autre client (Cursor, VS Code…) : ajoute un serveur HTTP à la même',
  'adresse, sans identifiant.',
  '',
  'Sans rien installer, la liste des outils :',
  `  curl -s ${adresse}/mcp \\`,
  "    -H 'content-type: application/json' \\",
  "    -H 'accept: application/json, text/event-stream' \\",
  `    -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`,
];

export function pageAccueil(musee, { site }) {
  const adresse = sansBarreFinale(site);
  const salles = musee.salles.map((s) => ({ ...s, oeuvres: [...musee.oeuvresDe(s.id)].sort((a, b) => a.annee - b.annee) }));
  const futurs = musee.oeuvres.filter((o) => o.type === 'futur').length;
  const reelles = musee.oeuvres.length - futurs;
  // L'étoile ne sert qu'à distinguer les souvenirs imaginés des faits : inutile quand ils le sont tous.
  const lignes = (o) => lignesOeuvre(o, { etoile: reelles > 0 });
  const nes = musee.oeuvres.filter((o) => o.racine).length;
  const racines = nes ? `, et ${nes} d’entre eux ${nes > 1 ? 'sont nés' : 'est né'} d’une réussite bien réelle, notée dessous` : '';
  const intro = reelles
    ? `Il fait nuit : ${reelles} réussites de l’Humanité et ${futurs} souvenirs du futur dorment dans le noir, et ta lampe les réveille.\nDans un navigateur : ${adresse}/musee/\nUne étoile (*) marque un souvenir du futur : il est imaginé.`
    : `Il fait nuit, en 2046 : ${futurs} souvenirs de ce que l’Humanité a réussi depuis 2026 dorment dans le noir, et ta lampe les réveille.\nDans un navigateur : ${adresse}/musee/\nCes souvenirs sont imaginés${racines}.`;
  // Une salle puis un cartel, pris dans les collections : les deux commandes à essayer ensuite.
  const detail = salles.find((s) => s.oeuvres.length);
  const essais = detail
    ? [{
        titre: 'Entrer dans une salle',
        texte: 'Chaque salle se lit avec la commande de ses cartels, et chaque cartel avec sa source.',
        brut: ['', `  curl -sL ${adresse}/salle/${detail.id}`, `  curl -sL ${adresse}/oeuvre/${detail.oeuvres[0].id}`],
      }]
    : [];
  return renderPage({
    titre: 'Nuit Lucide',
    sousTitre: 'Le musée qui se réveille. Ouvert de 16h39 à 8h01.',
    sections: [
      { texte: intro },
      ...salles.filter((s) => s.oeuvres.length).map((s) => ({ titre: s.nom, brut: s.oeuvres.flatMap(lignes) })),
      { titre: 'Les autres salles', liste: salles.filter((s) => !s.oeuvres.length && s.type !== 'accueil').map((s) => `${s.nom} : ${s.description}`) },
      ...essais,
      {
        titre: 'Brancher ton assistant sur le musée (serveur MCP)',
        texte: 'Il cherche une œuvre, décrit une salle, raconte, prépare une visite, peut réveiller un souvenir pour tous les visiteurs et, avec le code que tu lui donnes, t’emmener devant une œuvre après ton accord.',
        brut: ['', ...branchement(adresse)],
      },
    ],
    liens: [
      { label: 'Le musée en 3D', url: `${adresse}/musee/` },
      { label: 'La visite sans 3D', url: `${adresse}/visite` },
      { label: 'Le labo de vérification', url: `${adresse}/labo` },
      { label: 'Les souvenirs du futur des visiteurs', url: `${adresse}/exposition` },
      { label: 'Le serveur MCP', url: `${adresse}/mcp` },
      { label: 'Les souvenirs réveillés', url: `${adresse}/api/souvenirs` },
      { label: 'Les collections en JSON', url: `${adresse}/api/musee` },
    ],
  });
}
