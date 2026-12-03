// Une instance du musée partagé = un Durable Object de 12 visiteurs au plus.
// Sockets hibernables : entre deux messages, l'instance ne coûte rien. La dernière position de
// chacun voyage avec sa socket (pièce jointe, en mémoire) : rien n'est écrit dans le stockage,
// tout disparaît à la déconnexion.
import { EMOTES, PAR_INSTANCE, TAILLE_MAX, emoteValide, lireMessage, lirePosition, numeroLibre, oeuvreValide, tirerNom } from '../../www/musee/multi/protocole.js';
import { debit } from '../manette/protocole.js';

export const LIMITES = { p: 12, e: 1, vise: 5 };
export const ABUS_MAX = 60; // messages refusés par fenêtre de 5 s avant fermeture
export const BUDGET_JOUR = 150_000; // messages reçus par jour et par instance avant de ralentir les clients
export const ATTENTE_COMMUN = 30_000; // ms entre deux réveils communs de la même œuvre
const SAUVEGARDE_MS = 1000; // pièce jointe mise à jour au plus une fois par seconde

const hasardCrypto = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const envoyer = (ws, message) => {
  try {
    if (ws.readyState === 1) ws.send(typeof message === 'string' ? message : JSON.stringify(message));
  } catch {
    // socket fermée entre-temps
  }
};
const fermer = (ws, code, raison) => {
  try {
    ws.close(code, raison);
  } catch {
    // déjà fermée
  }
};

export class InstanceMusee {
  constructor(ctx, env, { paire = () => Object.values(new WebSocketPair()), repondre = (client) => new Response(null, { status: 101, webSocket: client }), horloge = Date.now, hasard = hasardCrypto } = {}) {
    this.ctx = ctx;
    this.env = env;
    this.paire = paire;
    this.repondre = repondre;
    this.horloge = horloge;
    this.hasard = hasard;
    this.vivants = new Map(); // ws → état en mémoire (reconstruit depuis la pièce jointe après hibernation)
    this.communs = new Map(); // œuvre → instant du dernier réveil commun
    this.budget = { jour: '', recus: 0 };
  }

  membres() {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === 1);
  }

  etat(ws) {
    let e = this.vivants.get(ws);
    if (!e) {
      const piece = ws.deserializeAttachment() ?? {};
      e = { i: piece.i ?? 0, nom: piece.nom ?? '', v: piece.v ?? null, vise: piece.vise ?? null, sauve: 0, limites: {}, refus: 0, fenetre: 0 };
      this.vivants.set(ws, e);
    }
    return e;
  }

  sauver(ws, e, force = false) {
    const t = this.horloge();
    if (!force && t - e.sauve < SAUVEGARDE_MS) return;
    e.sauve = t;
    ws.serializeAttachment({ i: e.i, nom: e.nom, v: e.v, vise: e.vise });
  }

  diffuser(message, sauf = null) {
    const texte = JSON.stringify(message);
    for (const ws of this.membres()) if (ws !== sauf) envoyer(ws, texte);
  }

  frequence() {
    return this.budget.recus > BUDGET_JOUR ? 2 : 10;
  }

  async fetch(requete) {
    const membres = this.membres();
    // compteur en direct : combien de lucioles dans cette instance (aucune socket ouverte)
    if (requete && new URL(requete.url).pathname === '/compte') return Response.json({ n: membres.length });
    if (membres.length >= PAR_INSTANCE) return new Response('instance pleine', { status: 409 });
    const etats = membres.map((ws) => this.etat(ws));
    const i = numeroLibre(new Set(etats.map((e) => e.i)));
    const nom = tirerNom(new Set(etats.map((e) => e.nom)), this.hasard);
    const [client, serveur] = this.paire();
    this.ctx.acceptWebSocket(serveur);
    const e = { i, nom, v: null, vise: null, sauve: 0, limites: {}, refus: 0, fenetre: 0 };
    this.vivants.set(serveur, e);
    this.sauver(serveur, e, true);
    const autres = etats.map(({ i: n, nom: x, v }) => ({ i: n, nom: x, v }));
    envoyer(serveur, { t: 'bienvenue', i, nom, autres, hz: this.frequence(), emotes: EMOTES });
    this.diffuser({ t: 'arrive', i, nom }, serveur);
    this.diffuser({ t: 'n', n: membres.length + 1 });
    return this.repondre(client);
  }

  // Compte les messages du jour ; au-delà du budget, les clients passent à 2 envois par seconde.
  compter() {
    const jour = new Date(this.horloge()).toISOString().slice(0, 10);
    if (jour !== this.budget.jour) Object.assign(this.budget, { jour, recus: 0 });
    this.budget.recus += 1;
    if (this.budget.recus === BUDGET_JOUR + 1) this.diffuser({ t: 'hz', hz: 2 });
  }

  autorise(ws, e, type) {
    const t = this.horloge();
    if (t - e.fenetre >= 5000) Object.assign(e, { fenetre: t, refus: 0 });
    e.limites[type] ??= debit(LIMITES[type], this.horloge);
    if (e.limites[type]()) return true;
    e.refus += 1;
    if (e.refus > ABUS_MAX) fermer(ws, 1008, 'trop de messages');
    return false;
  }

  webSocketMessage(ws, donnees) {
    const taille = typeof donnees === 'string' ? donnees.length : donnees.byteLength;
    if (taille > TAILLE_MAX) return fermer(ws, 1009, 'message trop gros');
    this.compter();
    const m = lireMessage(donnees);
    if (!m || !Object.hasOwn(LIMITES, m.t)) return undefined;
    const e = this.etat(ws);
    if (!this.autorise(ws, e, m.t)) return undefined;
    if (m.t === 'p') return this.position(ws, e, m);
    if (m.t === 'e') return emoteValide(m.e) ? this.diffuser({ t: 'e', i: e.i, e: m.e }, ws) : undefined;
    return this.vise(ws, e, m);
  }

  position(ws, e, m) {
    const v = lirePosition(m.v);
    if (!v) return;
    e.v = v;
    this.sauver(ws, e);
    this.diffuser({ t: 'p', i: e.i, v }, ws);
  }

  // Deux lampes ou plus sur la même œuvre : réveil commun, annoncé à toute l'instance.
  vise(ws, e, m) {
    const o = m.o ?? null;
    if (!oeuvreValide(o) || o === e.vise) return;
    e.vise = o;
    this.sauver(ws, e, true);
    if (o === null) return;
    const ensemble = this.membres().map((w) => this.etat(w)).filter((x) => x.vise === o);
    const t = this.horloge();
    if (ensemble.length < 2 || t - (this.communs.get(o) ?? -Infinity) < ATTENTE_COMMUN) return;
    this.communs.set(o, t);
    this.diffuser({ t: 'commun', o, i: ensemble.map((x) => x.i).sort((a, b) => a - b) });
  }

  webSocketClose(ws) {
    const e = this.etat(ws);
    this.vivants.delete(ws);
    fermer(ws, 1000, 'au revoir');
    const restants = this.membres().filter((w) => w !== ws);
    for (const w of restants) {
      envoyer(w, { t: 'part', i: e.i });
      envoyer(w, { t: 'n', n: restants.length });
    }
  }

  webSocketError(ws) {
    this.webSocketClose(ws);
  }
}
