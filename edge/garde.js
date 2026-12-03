// Garde invisible du guide (POST /api/assistant), vérifiée à l'edge avec Turnstile.
// Jamais bloquante pour un visiteur : un jeton valide passe toujours ; sans jeton (script
// bloqué, robot, réseau), la question passe aussi, dans la limite de 50 par jour pour
// tout le site. Le quota du guide (300 questions par jour) reste ainsi aux humains.
export const ENTETE_JETON = 'x-turnstile';
export const SANS_JETON_PAR_JOUR = 50;
export const ACTION = 'guide';
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const HOTES = new Set(['nuitlucide.fr', 'edge.nuitlucide.fr']);

export const gardee = (methode, url) => methode === 'POST' && url.pathname === '/api/assistant';
export const jourDe = (instant) => new Date(instant).toISOString().slice(0, 10);

export const MESSAGE_ROBOTS = 'Le guide a reçu beaucoup de questions sans passer par le musée aujourd’hui. Recharge la page pour lui reparler.';

/** Vrai si Turnstile confirme le jeton, pour notre site et pour le guide. Faux sur toute erreur. */
export async function verifierJeton({ jeton, secret, ip, appeler }) {
  if (typeof jeton !== 'string' || jeton.length === 0 || jeton.length > 2048) return false;
  const corps = new FormData();
  corps.append('secret', secret);
  corps.append('response', jeton);
  if (ip) corps.append('remoteip', ip);
  try {
    const r = await appeler(SITEVERIFY, { method: 'POST', body: corps });
    const verdict = await r.json();
    return verdict.success === true && HOTES.has(verdict.hostname) && (verdict.action ?? ACTION) === ACTION;
  } catch {
    return false;
  }
}

/**
 * Compteur des questions sans jeton, un seul pour tout le site (Durable Object nommé « guide »).
 * Les accès au stockage d'un Durable Object sont sérialisés : deux questions simultanées
 * ne peuvent pas dépasser la limite ensemble.
 */
export class CompteurGuide {
  constructor(ctx) {
    this.ctx = ctx;
  }

  async fetch(requete) {
    const { jour, max } = await requete.json();
    const cle = `sans-jeton:${jour}`;
    const deja = (await this.ctx.storage.get(cle)) ?? 0;
    if (deja >= max) return Response.json({ autorise: false, compte: deja });
    await this.ctx.storage.put(cle, deja + 1);
    return Response.json({ autorise: true, compte: deja + 1 });
  }
}
