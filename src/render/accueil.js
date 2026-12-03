// L'accueil pour le terminal : « curl -sL https://nuitlucide.fr » raconte le même musée que la
// page web, sur 80 colonnes, à partir des mêmes collections (src/data/musee.js).
import { renderPage, wrap, WIDTH } from './terminal.js';

const COLONNE = 8; // « 2031* » puis le texte, aligné sous le titre

// « 2031* Titre », puis la phrase de réveil, alignée sous le titre.
export function lignesOeuvre(o) {
  const marge = ' '.repeat(COLONNE);
  const [titre, ...suite] = wrap(o.titre, WIDTH - COLONNE);
  const annee = `${o.annee}${o.type === 'futur' ? '*' : ''}`.padEnd(5);
  return [`  ${annee} ${titre}`, ...[...suite, ...wrap(o.resume, WIDTH - COLONNE)].map((l) => marge + l)];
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
  const adresse = String(site).replace(/\/+$/, '');
  const salles = musee.salles.map((s) => ({ ...s, oeuvres: [...musee.oeuvresDe(s.id)].sort((a, b) => a.annee - b.annee) }));
  const futurs = musee.oeuvres.filter((o) => o.type === 'futur').length;
  return renderPage({
    titre: 'Nuit Lucide',
    sousTitre: 'Le musée qui se réveille. Ouvert de 16h39 à 8h01.',
    sections: [
      {
        texte: `Il fait nuit : ${musee.oeuvres.length - futurs} réussites de l’Humanité et ${futurs} souvenirs du futur dorment dans le noir, de 2006 à 2046, et ta lampe les réveille.\nDans un navigateur : ${adresse}/musee/\nUne étoile (*) marque un souvenir du futur : il est imaginé.`,
      },
      ...salles.filter((s) => s.oeuvres.length).map((s) => ({ titre: s.nom, brut: s.oeuvres.flatMap(lignesOeuvre) })),
      { titre: 'Les autres salles', liste: salles.filter((s) => !s.oeuvres.length && s.type !== 'accueil').map((s) => `${s.nom} : ${s.description}`) },
      {
        titre: 'Brancher ton assistant sur le musée (serveur MCP)',
        texte: 'Il cherche une œuvre, décrit une salle, raconte, prépare une visite, et peut réveiller un souvenir pour tous les visiteurs.',
        brut: ['', ...branchement(adresse)],
      },
    ],
    liens: [
      { label: 'Le musée en 3D', url: `${adresse}/musee/` },
      { label: 'La visite sans 3D', url: `${adresse}/visite` },
      { label: 'Le labo de vérification', url: `${adresse}/labo` },
      { label: 'Le serveur MCP', url: `${adresse}/mcp` },
      { label: 'Les souvenirs réveillés', url: `${adresse}/api/souvenirs` },
      { label: 'Les collections en JSON', url: `${adresse}/api/musee` },
    ],
  });
}
