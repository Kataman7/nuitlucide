// Les salles et les cartels pour le terminal : « curl -sL nuitlucide.fr/salle/espace », puis
// « curl -sL nuitlucide.fr/oeuvre/… ». Un navigateur est renvoyé au même endroit de la visite.
import { isTerminalClient, sendText } from './negotiate.js';
import { renderPage } from './terminal.js';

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

export function pageSalle(s, { musee, site }) {
  return renderPage({
    titre: s.nom,
    sousTitre: s.description,
    sections: musee.dansSalle(s.id).map((o) => ({
      titre: avecAnnee(o),
      texte: o.resume,
      liste: o.racine ? [`Ses racines : ${avecAnnee(o.racine)}`] : undefined,
      // La commande reste d'un seul tenant, pour être copiée telle quelle.
      brut: [`  curl -sL ${site}/oeuvre/${encodeURIComponent(o.id)}`],
    })),
    liens: [
      { label: 'Dans la visite', url: `${site}/visite#salle-${encodeURIComponent(s.id)}` },
      { label: 'Tout le musée au terminal', url: site },
    ],
  });
}

export function routesCartels(app, { musee, site }) {
  const montrer = (nature, trouver, page) => app.get(`/${nature}/:ref`, (req, res, next) => {
    const fiche = req.params.ref.length <= REFERENCE_MAX && trouver(req.params.ref);
    if (!fiche) return next();
    if (isTerminalClient(req)) return sendText(res, page(fiche, { musee, site }));
    return res.set('Vary', 'Accept, User-Agent').redirect(302, `/visite#${nature}-${encodeURIComponent(fiche.id)}`);
  });
  montrer('salle', musee.salle, pageSalle);
  montrer('oeuvre', musee.oeuvre, pageOeuvre);
}
