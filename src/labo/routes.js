// Routes du labo de vérification. À monter avant les fichiers statiques :
//   app.use(routeurLabo({ logger }));
import express from 'express';
import { isTerminalClient, sendText } from '../render/negotiate.js';
import { renderPage } from '../render/terminal.js';
import { chargerMusee } from '../mcp/musee.js';
import { visiteurDe } from '../mcp/stockage.js';
import { cas, controles, lireEditions, resultat } from './calcul.js';
import { creerDecisions } from './decisions.js';
import { FICHIER_RELECTURES, lireReleve } from './relever.js';
import { bilanSources, VERDICTS } from './sources.js';

const jourDe = (date) => new Date(date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });

// Une racine que le contrôle n'a pas confirmée, en une ligne de terminal.
const ligneRacine = (s) =>
  s.relecture
    ? `${s.racine} : fermée au robot, relue au navigateur le ${jourDe(s.relecture.le)} : ${VERDICTS[s.relecture.verdict] ?? VERDICTS['a-revoir']}. ${s.relecture.note}`
    : `${s.racine} : ${VERDICTS[s.verdict]}`;

export function routeurLabo({ logger, editions = lireEditions(undefined, logger), decisions = creerDecisions({ logger }), musee = chargerMusee({ logger }), releve = lireReleve(undefined, logger), relectures = lireReleve(FICHIER_RELECTURES, logger), site = process.env.PUBLIC_URL ?? 'https://nuitlucide.fr' } = {}) {
  const routeur = express.Router();
  const bilan = { resultat: resultat(editions), cas: cas(editions), editions: controles(editions) };
  const sources = bilanSources(musee.oeuvres, releve, relectures);
  const sansCache = (res) => res.set('Cache-Control', 'no-store');

  routeur.get('/api/labo', (_req, res) => sansCache(res).json({ ...bilan, decisions: decisions.liste({ limite: 20 }) }));
  routeur.get('/api/labo/sources', (_req, res) => sansCache(res).json(sources));

  routeur.get('/api/labo/decisions', (req, res) => {
    const filtre = typeof req.query.cas === 'string' ? req.query.cas : undefined;
    sansCache(res).json({ persistant: decisions.persistant(), decisions: decisions.liste({ cas: filtre, limite: 100 }) });
  });

  routeur.post('/api/labo/decisions', express.json({ limit: '4kb' }), (req, res) => {
    const vise = bilan.cas.find((c) => c.id === req.body?.cas);
    if (!vise) return res.status(404).json({ erreur: 'Cas inconnu.' });
    const { statut, ...corps } = decisions.ajouter({ cas: vise, choix: req.body.choix, motif: req.body.motif }, visiteurDe(req));
    if (statut === 201) logger?.info('labo', 'Décision enregistrée', { cas: vise.id, choix: corps.decision.choix });
    return res.status(statut).json(corps);
  });

  // Le même contrôle en texte, pour curl.
  routeur.get(['/labo', '/labo/'], (req, res, next) => {
    if (!isTerminalClient(req)) return next();
    const r = bilan.resultat;
    if (!r) return next();
    const journal = decisions.liste({ limite: 5 });
    return sendText(
      res,
      renderPage({
        titre: 'Le labo de vérification',
        sousTitre: r.phrase,
        sections: [
          { titre: 'La règle', texte: `${r.regle} Calcul : ${r.multiplication.calcul} = ${r.multiplication.texte}.` },
          ...bilan.cas.map((c) => ({ titre: c.titre, texte: c.constat, liste: c.mesures.map((m) => `${m.libelle} : ${m.avant} → ${m.apres}`) })),
          { titre: 'Dernières décisions', liste: journal.length ? journal.map((d) => `n° ${d.numero} · ${d.titre} · ${d.libelle} · « ${d.motif} »`) : ['Aucune pour le moment.'] },
          { titre: 'Les racines du musée, relues à la source', texte: sources.phrase, liste: sources.racines.filter((s) => s.verdict !== 'confirmee').map(ligneRacine) },
        ],
        liens: [
          { label: 'Labo', url: `${site}/labo/` },
          { label: 'Décisions (JSON)', url: `${site}/api/labo/decisions` },
          { label: 'Sources des racines (JSON)', url: `${site}/api/labo/sources` },
          ...r.sources.map((s) => ({ label: `Archive ${s.annee}`, url: s.url })),
        ],
      }),
    );
  });

  return routeur;
}
