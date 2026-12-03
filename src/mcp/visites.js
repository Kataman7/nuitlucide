// Les visites composées par un assistant (outil MCP composer_visite_guidee) : il choisit les œuvres et
// leur ordre, le musée garde le parcours sous un code, la page /parcours/<code> le raconte et la 3D
// peut l'allumer œuvre par œuvre. Rien d'écrit librement n'est publié : des œuvres du musée et un
// titre tiré d'une courte liste.
import { randomInt } from 'node:crypto';
import path from 'node:path';
import { esc, typo } from '../musee/visite.js';
import { isTerminalClient, sendText } from '../render/negotiate.js';
import { renderPage } from '../render/terminal.js';
import { creerLimite, creerStockage, dossierDonnees } from './stockage.js';

export const AMBIANCES = {
  ronde: 'La ronde du gardien',
  insomnie: 'Insomnie de trois heures du matin',
  aube: 'Avant que le jour efface tout',
  'petite-lampe': 'Pour une petite lampe de poche',
  'bonnes-nouvelles': 'Les bonnes nouvelles d’abord',
};
export const ETAPES = { min: 2, max: 8 };

export const REFUS_VISITES = {
  visiteur: 'Beaucoup de visites d’un coup : laisse la précédente s’allumer, puis réessaie dans quelques minutes.',
  jour: 'Le musée a composé assez de visites pour aujourd’hui : il reprend demain.',
};

// Six caractères sans ambiguïté (ni O ni 0, ni I ni 1) : un code se lit à voix haute.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE = /^[A-HJ-NP-Z2-9]{6}$/;
const JOUR = 24 * 60 * 60 * 1000;
const valide = (v) => Number.isInteger(v?.total) && v.total >= 0 && Array.isArray(v.visites);

export function creerVisites({
  fichier = path.join(dossierDonnees(), 'visites.json'),
  maintenant = Date.now,
  tirer = randomInt,
  gardees = 500,
  parVisiteur = 6,
  parJour = 500,
  logger,
} = {}) {
  const stockage = creerStockage({ fichier, valide, logger, defaut: () => ({ total: 0, visites: [] }) });
  const rythme = creerLimite({ max: parVisiteur, fenetreMs: 10 * 60 * 1000, maintenant });
  const journee = creerLimite({ max: parJour, fenetreMs: JOUR, maintenant });

  const lire = (code) => {
    const c = String(code ?? '').toUpperCase();
    return CODE.test(c) ? (stockage.lire().visites.find((v) => v.code === c) ?? null) : null;
  };
  const nouveauCode = () => {
    let code;
    do code = Array.from({ length: 6 }, () => ALPHABET[tirer(ALPHABET.length)]).join('');
    while (lire(code));
    return code;
  };

  return {
    lire,
    total: () => stockage.lire().total,
    // `ids` : des œuvres déjà vérifiées par l'appelant. Les plus anciennes visites laissent la place.
    composer({ ids, ambiance = 'ronde' }, { visiteur = 'inconnu' } = {}) {
      if (!rythme(visiteur)) return { refus: 'visiteur' };
      if (!journee('tous')) return { refus: 'jour' };
      const visite = { code: nouveauCode(), ambiance, oeuvres: ids, quand: new Date(maintenant()).toISOString() };
      const { total, visites } = stockage.lire();
      stockage.ecrire({ total: total + 1, visites: [...visites, visite].slice(-gardees) });
      return { visite, total: total + 1 };
    },
  };
}

// Un parcours gardé, relu avec les fiches à jour du musée ; une œuvre disparue est sautée.
export function versParcours(visite, musee, site) {
  const etapes = visite.oeuvres
    .map((id) => musee.oeuvres.find((o) => o.id === id))
    .filter(Boolean)
    .map((o, i) => ({
      etape: i + 1,
      id: o.id,
      titre: o.titre,
      annee: o.annee,
      type: o.type,
      salle: o.salle,
      nomSalle: musee.nomSalle(o.salle),
      resume: o.resume,
      ...(o.racine ? { racine: { titre: o.racine.titre, annee: o.racine.annee, source: o.racine.source } } : {}),
      lien: `${site}/visite#oeuvre-${encodeURIComponent(o.id)}`,
    }));
  return {
    code: visite.code,
    titre: AMBIANCES[visite.ambiance] ?? AMBIANCES.ronde,
    quand: visite.quand,
    etapes,
    lien: `${site}/parcours/${visite.code}`,
    lien3d: `${site}/musee/?visite=${visite.code}`,
  };
}

const annee = (e) => (e.annee ? `${e.annee}${e.type === 'futur' ? ', souvenir du futur' : ''}` : '');
const ne = (r) => `Né d’un fait réel : ${r.titre}${r.annee ? ` (${r.annee})` : ''}`;
const racineHtml = (r) => {
  if (!r) return '';
  const source = r.source ? ` · <a href="${esc(r.source)}" rel="noopener">source</a>` : '';
  return `\n<p class="cartel-mentions">${typo(ne(r))}${source}</p>`;
};

function page(titre, corps) {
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

export function pageParcours(p) {
  const etapes = p.etapes
    .map((e) => `<li><p><strong><a href="/visite#oeuvre-${esc(encodeURIComponent(e.id))}">${typo(e.titre)}</a></strong></p>
<p class="cartel-mentions">${typo([annee(e), e.nomSalle].filter(Boolean).join(' · '))}</p>
<p>${typo(e.resume)}</p>${racineHtml(e.racine)}</li>`)
    .join('\n');
  return page(p.titre, `<h1>${typo(p.titre)}</h1>
<p class="chapeau">${typo(`Une visite composée par un assistant, en ${p.etapes.length} étapes. Code ${p.code}.`)}</p>
<p><a class="bouton" href="/musee/?visite=${esc(p.code)}">Suivre la visite dans le musée 3D</a></p>
<ol>
${etapes}
</ol>`);
}

function texteParcours(p, site) {
  return renderPage({
    titre: p.titre,
    sousTitre: `Visite composée par un assistant · code ${p.code}`,
    sections: [{ liste: p.etapes.map((e) => [e.titre, annee(e), e.nomSalle, e.racine && ne(e.racine)].filter(Boolean).join(' · ')) }],
    liens: [
      { label: 'Dans le musée', url: p.lien3d },
      { label: 'Accueil', url: site },
    ],
  });
}

const INCONNUE = 'Aucune visite ne porte ce code.';

export function routesVisites(app, { musee, visites, site }) {
  // Un code inconnu, ou une visite dont toutes les œuvres ont quitté les collections : rien à suivre.
  const parcoursDe = (code) => {
    const v = visites.lire(code);
    const p = v ? versParcours(v, musee, site) : null;
    return p?.etapes.length ? p : null;
  };
  app.get('/api/visites/:code', (req, res) => {
    const p = parcoursDe(req.params.code);
    if (!p) return res.status(404).json({ erreur: INCONNUE });
    return res.set('Cache-Control', 'no-store').json(p);
  });
  app.get('/parcours/:code', (req, res) => {
    const p = parcoursDe(req.params.code);
    res.status(p ? 200 : 404).set('Cache-Control', 'no-store');
    if (isTerminalClient(req)) return sendText(res, p ? texteParcours(p, site) : `${INCONNUE}\n`);
    res.set('Vary', 'Accept, User-Agent').type('html');
    return res.send(p ? pageParcours(p) : page('Visite introuvable', `<h1>Visite introuvable</h1><p>${typo(INCONNUE)}</p><p><a href="/visite">Voir tout le musée</a></p>`));
  });
}
