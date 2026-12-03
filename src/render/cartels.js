// La visite, les salles et les cartels pour le terminal : « curl -sL nuitlucide.fr/visite », puis
// /salle/espace ou /oeuvre/…. Un navigateur est renvoyé au même endroit de la visite.
import { isTerminalClient, sendText } from './negotiate.js';
import { renderPage, WIDTH, wrap } from './terminal.js';

const REFERENCE_MAX = 80;

const avecAnnee = (x) => (x.annee ? `${x.titre} (${x.annee})` : x.titre);
const paragraphes = (...blocs) => blocs.filter(Boolean).join('\n\n');
const source = (x) => ({ label: x.sourceNom ? `Source (${x.sourceNom})` : 'Source', url: x.source });

// La racine : la réussite bien réelle dont le souvenir est né, avec le crédit de sa photo.
const sectionRacine = (r) => ({
  titre: 'Ses racines : une réussite bien réelle',
  texte: paragraphes(avecAnnee(r), r.texte || r.resume, [r.qui, r.lieu].filter(Boolean).join(' · '), r.credit && `Photo : ${r.credit}`),
});

export function pageOeuvre(o, { musee, site }) {
  const r = o.racine;
  return renderPage({
    titre: o.titre,
    sousTitre: [o.annee, musee.nomSalle(o.salle), o.rarete, o.inventaire].filter(Boolean).join(' · '),
    sections: [
      { texte: paragraphes(o.type === 'futur' && 'Souvenir du futur, imaginé pour le musée.', o.texte || o.resume) },
      ...(r ? [sectionRacine(r)] : []),
    ],
    liens: [
      ...[r ?? o].filter((x) => x.source).map(source),
      { label: 'Dans la visite', url: `${site}/visite#oeuvre-${encodeURIComponent(o.id)}` },
      { label: 'Sa salle au terminal', url: `${site}/salle/${encodeURIComponent(o.salle)}` },
    ],
  });
}

const SANS_CARTEL = [{ texte: 'Aucun cartel à lire ici : cette salle se parcourt dans un navigateur.' }];

export function pageSalle(s, { musee, site }) {
  const cartels = musee.dansSalle(s.id).map((o) => ({
    titre: avecAnnee(o),
    texte: o.resume,
    liste: o.racine ? [`Ses racines : ${avecAnnee(o.racine)}`] : undefined,
    // La commande reste d'un seul tenant, pour être copiée telle quelle.
    brut: [`  curl -sL ${site}/oeuvre/${encodeURIComponent(o.id)}`],
  }));
  return renderPage({
    titre: s.nom,
    sousTitre: s.description,
    sections: cartels.length ? cartels : SANS_CARTEL,
    liens: [
      // Le labo, lui, a son propre contrôle en texte.
      ...(s.id === 'labo' ? [{ label: 'Le contrôle au terminal', url: `${site}/labo` }] : []),
      { label: 'Dans la visite', url: `${site}/visite#salle-${encodeURIComponent(s.id)}` },
      { label: 'Tout le musée au terminal', url: site },
    ],
  });
}

// La visite sans 3D au terminal : salle par salle, chaque cartel et la commande qui l'ouvre.
export function pageVisite({ musee, site }) {
  const commande = (o) => `    curl -sL ${site}/oeuvre/${encodeURIComponent(o.id)}`;
  const entree = (o) => [...wrap(avecAnnee(o), WIDTH - 2).map((l) => `  ${l}`), commande(o)];
  const salles = musee.salles
    .map((s) => ({ titre: s.nom, brut: musee.dansSalle(s.id).flatMap(entree) }))
    .filter((s) => s.brut.length);
  const n = musee.oeuvres.length;
  return renderPage({
    titre: 'La visite, salle par salle',
    sousTitre: `${n} cartel${n > 1 ? 's' : ''}. Sous chaque titre, la commande qui l’ouvre avec sa source.`,
    sections: salles.length ? salles : [{ texte: 'Aucun cartel à lire pour le moment.' }],
    liens: [
      { label: 'La visite dans un navigateur', url: `${site}/visite` },
      { label: 'Tout le musée au terminal', url: site },
    ],
  });
}

// La page de la visite répond aussi aux demandes sans aucun en-tête : le texte n'est rendu qu'à un
// client qui se présente, ou qui le demande.
const veutLeTexte = (req) => isTerminalClient(req) && (req.query.format === 'text' || Boolean(req.headers['user-agent']));

// Au terminal, une adresse qui ne mène à rien rend le plan : chaque salle et sa commande.
export function pageInconnue({ musee, site }) {
  return renderPage({
    titre: 'Rien dans le noir à cette adresse',
    sections: [{
      titre: 'Les salles qui ont des cartels',
      brut: musee.salles.filter((s) => musee.dansSalle(s.id).length).map((s) => `  curl -sL ${site}/salle/${encodeURIComponent(s.id)}`),
    }],
    liens: [{ label: 'Tout le musée au terminal', url: site }],
  });
}

export function routesCartels(app, { musee, site }) {
  app.get('/visite', (req, res, next) => (veutLeTexte(req) ? sendText(res, pageVisite({ musee, site })) : next()));
  const montrer = (nature, trouver, page) => app.get(`/${nature}/:ref`, (req, res, next) => {
    const fiche = req.params.ref.length <= REFERENCE_MAX && trouver(req.params.ref);
    // La référence saisie n'est jamais recopiée dans la réponse.
    if (!fiche) return isTerminalClient(req) ? sendText(res.status(404), pageInconnue({ musee, site })) : next();
    if (isTerminalClient(req)) return sendText(res, page(fiche, { musee, site }));
    return res.set('Vary', 'Accept, User-Agent').redirect(302, `/visite#${nature}-${encodeURIComponent(fiche.id)}`);
  });
  montrer('salle', musee.salle, pageSalle);
  montrer('oeuvre', musee.oeuvre, pageOeuvre);
}
