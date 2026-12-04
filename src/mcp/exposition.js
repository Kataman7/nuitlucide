// L'exposition éphémère « Ton souvenir du futur » : à la borne de la baie, le visiteur choisit un
// domaine, des porteurs, une réussite et une année dans des listes fermées
// (src/data/souvenir-futur.json). Aucun texte libre n'entre : seuls des identifiants connus passent.
// Le guide écrit le cartel (clé côté serveur uniquement) ; sans lui, un cartel est composé à partir
// des mêmes choix. Les cartels déposés rejoignent le mur de la baie (/api/souvenirs-futur).
import { randomInt } from 'node:crypto';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { compterMots } from '../data/musee.js';
import { lireSouvenirFutur } from '../data/souvenir-futur.js';
import { sansBarreFinale } from '../render/adresse.js';
import { pageMur, texteMur } from '../render/exposition.js';
import { isTerminalClient, sendText } from '../render/negotiate.js';
import { MODELE } from './assistant.js';
import { creerLimite, creerStockage, dossierDonnees } from './stockage.js';

// Les identifiants envoyés → les choix du musée, ou null si l'un d'eux est inconnu. La réussite doit
// appartenir au domaine choisi ; quand elle n'est pas demandée, le gardien en tire une de ce domaine.
export function composer(donnees, choix, tirer = randomInt) {
  const etapes = new Map(donnees.etapes.map((e) => [e.id, e]));
  const trouver = (liste, id) => (typeof id === 'string' ? liste?.find((c) => c.id === id) : undefined);
  const domaine = trouver(etapes.get('domaine').choix, choix?.domaine);
  if (!domaine) return null;
  const porteurs = trouver(etapes.get('porteurs').choix, choix.porteurs);
  const reussites = etapes.get('reussite').parDomaine[domaine.id];
  const reussite = choix.reussite === undefined ? reussites[tirer(reussites.length)] : trouver(reussites, choix.reussite);
  const annee = trouver(etapes.get('annee').choix, choix.annee);
  if (!porteurs || !reussite || !annee) return null;
  return { domaine, porteurs, reussite, annee: Number(annee.id) };
}

// L'objet exposé dans la vitrine du cartel composé sans le guide, un par domaine.
const VITRINE = {
  ocean: { titre: 'La mer retrouvée', objet: 'un galet poli par la marée porte la date du premier jour' },
  foret: { titre: 'La forêt revenue', objet: 'une graine séchée attend qu’on la replante' },
  sante: { titre: 'La santé partagée', objet: 'un carnet de consultations garde les prénoms des premiers soignés' },
  eau: { titre: 'L’eau retrouvée', objet: 'un bocal d’eau claire porte encore l’étiquette du premier relevé' },
  energie: { titre: 'La lumière gardée', objet: 'une petite ampoule reste allumée toute la nuit, sans facture' },
  savoir: { titre: 'Le savoir transmis', objet: 'un crayon taillé jusqu’au bout raconte les soirées d’apprentissage' },
};

const minuscule = (t) => t.charAt(0).toLowerCase() + t.slice(1);

// « Une classe… a fait », « Des pêcheuses… ont fait » : la réussite s'accorde avec ses porteurs.
export function accorder(porteurs, reussite) {
  const un = /^(Une?) /.exec(porteurs)?.[1];
  if (!un) return `${porteurs} ${reussite}`;
  const pronom = un === 'Une' ? 'elle' : 'il';
  return `${porteurs} ${reussite.replace(/^ont /, 'a ').replace('qu’ils ne consomment', `qu’${pronom} ne consomme`)}`;
}

export function cartelDeSecours({ domaine, porteurs, reussite, annee }) {
  const { titre, objet } = VITRINE[domaine.id] ?? { titre: 'Un souvenir du futur', objet: 'une page blanche attend la suite' };
  return {
    titre,
    texte: `En ${annee}, ${minuscule(accorder(porteurs.libelle, reussite.libelle))}. Au début, personne n’y croyait vraiment, pas même le gardien de nuit. Il a fallu des saisons de patience, quelques ratés et beaucoup de coups de main. Dans la vitrine, ${objet}.`,
  };
}

const CARTEL = z.object({ titre: z.string(), texte: z.string() });
const MOTS = [30, 90];
// Ni adresse, ni mise en forme, ni caractère de commande : le texte se lit aussi au terminal.
const INTERDIT = /https?:|www\.|[<>{}*#`|]|\p{Cc}/u;

// Un texte écrit par le guide n'est affiché que s'il a la forme d'un cartel.
export function cartelAcceptable(brut) {
  const propre = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
  const titre = propre(brut?.titre);
  const texte = propre(brut?.texte);
  const mots = compterMots(texte);
  if (titre.length < 3 || titre.length > 60 || mots < MOTS[0] || mots > MOTS[1]) return null;
  return INTERDIT.test(`${titre} ${texte}`) ? null : { titre, texte };
}

export function consigne(donnees) {
  return [
    'Tu es le conservateur de nuit du musée « Nuit Lucide », en 2046.',
    'Tu écris le cartel d’un souvenir du futur : une réussite imaginée, précise et sensible, à partir des choix d’un visiteur.',
    'Réponds avec un titre de 50 caractères au plus et un texte de 45 à 65 mots, en français, en un seul paragraphe.',
    'Termine par l’objet exposé dans la vitrine, avec un détail concret.',
    'N’invente ni personne nommée, ni marque, ni chiffre présenté comme officiel. Pas de liste ni d’adresse web.',
    donnees.amorces?.[0] ? `Voici le ton, d’après un autre cartel du musée : ${donnees.amorces[0].texte}` : '',
  ].filter(Boolean).join(' ');
}

export function creerRedacteur({ donnees, cle = process.env.ANTHROPIC_API_KEY, client = cle ? new Anthropic({ apiKey: cle, maxRetries: 0, timeout: 12_000 }) : null, logger } = {}) {
  const systeme = consigne(donnees);
  return async (c) => {
    if (client) {
      try {
        const demande = `Domaine : ${c.domaine.libelle}. Réussite : ${accorder(c.porteurs.libelle, c.reussite.libelle)}. Année : ${c.annee}.`;
        const r = await client.messages.parse({
          model: MODELE,
          max_tokens: 2000,
          output_config: { effort: 'low', format: zodOutputFormat(CARTEL) },
          system: systeme,
          messages: [{ role: 'user', content: demande }],
        });
        const cartel = r.stop_reason === 'refusal' ? null : cartelAcceptable(r.parsed_output);
        if (cartel) return { ...cartel, par: 'guide' };
        logger?.warn('exposition', 'Cartel du guide écarté', { arret: r.stop_reason });
      } catch (e) {
        logger?.error('exposition', String(e?.message ?? e).slice(0, 300), { statut: e?.status });
      }
    }
    return { ...cartelDeSecours(c), par: 'secours' };
  };
}

const JOUR = 24 * 60 * 60 * 1000;
const AFFICHES = 12; // places du mur de la baie
const numero = (n) => `NL-EPH-${String(n).padStart(4, '0')}`;
const valide = (v) => Number.isInteger(v?.depots) && v.depots >= 0 && Array.isArray(v.souvenirs);

// Les cartels d'amorce du musée ouvrent l'inventaire de l'exposition.
const amorcesDe = (donnees) => donnees.amorces.map((a, i) => ({ id: a.id, numero: numero(i + 1), titre: a.titre, qui: a.qui, annee: a.annee, domaine: a.domaine, texte: a.texte }));

export const REFUS_EXPOSITION = {
  visiteur: 'Un souvenir à la fois : le conservateur reprend son souffle, reviens dans quelques minutes.',
  jour: 'Le mur est plein pour aujourd’hui : l’exposition reprend demain.',
};

export function creerExposition({
  fichier = path.join(dossierDonnees(), 'exposition.json'),
  donnees = lireSouvenirFutur(),
  logger,
  rediger = creerRedacteur({ donnees, logger }),
  maintenant = Date.now,
  parVisiteur = 3,
  parJour = 300,
  gardes = 60,
} = {}) {
  const stockage = creerStockage({ fichier, valide, logger, defaut: () => ({ depots: 0, souvenirs: [] }) });
  const rythme = creerLimite({ max: parVisiteur, fenetreMs: 10 * 60 * 1000, maintenant });
  const journee = creerLimite({ max: parJour, fenetreMs: JOUR, maintenant });
  const amorces = amorcesDe(donnees);

  return {
    choix: () => ({ titre: donnees.titre, intro: donnees.intro, etapes: donnees.etapes }),
    // Le mur : les souvenirs rapportés par les visiteurs, le plus récent d'abord, puis ceux du musée.
    liste() {
      const { souvenirs, depots } = stockage.lire();
      return { souvenirs: [...souvenirs, ...amorces].slice(0, AFFICHES), depots };
    },
    async deposer(choix, { visiteur = 'inconnu' } = {}) {
      const c = composer(donnees, choix);
      if (!c) return { refus: 'choix' };
      if (!rythme(visiteur)) return { refus: 'visiteur' };
      if (!journee('tous')) return { refus: 'jour' };
      const cartel = await rediger(c);
      const { depots, souvenirs } = stockage.lire(); // relu après l'attente : d'autres ont pu déposer
      const n = depots + 1;
      const souvenir = {
        id: `futur-${n}`,
        numero: numero(amorces.length + n),
        titre: cartel.titre,
        qui: c.porteurs.libelle,
        annee: c.annee,
        domaine: c.domaine.id,
        texte: cartel.texte,
        quand: new Date(maintenant()).toISOString(),
      };
      stockage.ecrire({ depots: n, souvenirs: [souvenir, ...souvenirs].slice(0, gardes) });
      return { souvenir, par: cartel.par };
    },
  };
}

const CHOIX_ATTENDUS = 'Choisis dans les listes : { "choix": { "domaine", "porteurs", "reussite", "annee" } }.';

export function routesExposition(app, { exposition, visiteurDe, logger, site = process.env.PUBLIC_URL ?? 'https://nuitlucide.fr' }) {
  const adresse = sansBarreFinale(site);
  // Le mur se lit aussi hors de la 3D : une page pour le navigateur, 80 colonnes pour le terminal.
  app.get('/exposition', (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (isTerminalClient(req)) return sendText(res, texteMur(exposition.choix(), exposition.liste(), adresse));
    return res.set('Vary', 'Accept, User-Agent').type('html').send(pageMur(exposition.choix(), exposition.liste(), adresse));
  });
  app.get('/api/souvenirs-futur/choix', (_req, res) => res.set('Cache-Control', 'public, max-age=300').json(exposition.choix()));
  app.get('/api/souvenirs-futur', (_req, res) => res.set('Cache-Control', 'no-store').json(exposition.liste()));
  app.post('/api/souvenirs-futur', async (req, res) => {
    const r = await exposition.deposer(req.body?.choix, { visiteur: visiteurDe(req) });
    if (r.refus === 'choix') return res.status(400).json({ erreur: CHOIX_ATTENDUS });
    if (r.refus) return res.status(429).json({ erreur: REFUS_EXPOSITION[r.refus] });
    logger?.info('exposition', 'Souvenir du futur déposé', { numero: r.souvenir.numero, par: r.par });
    return res.status(201).json({ souvenir: r.souvenir });
  });
}
