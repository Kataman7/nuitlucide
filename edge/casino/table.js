// Une table de blackjack = un Durable Object de 4 places. Le serveur tient tout : le sabot
// (mélangé par crypto), les mises, les tours, le croupier et les gains. Le navigateur n'envoie
// que des intentions (miser, tirer, rester, doubler) et n'affiche que ce qu'il reçoit.
// L'état est gardé dans le stockage de l'objet (il survit à l'hibernation entre deux coups) ;
// les délais (mises, tour d'un joueur, fin de manche) passent par les alarmes.
import { numeroLibre, tirerNom } from '../../www/musee/multi/protocole.js';
import { croupierTire, estBlackjack, gain, hasardUniforme, miseValide, nouveauSabot, sauteLaBanque, valeur } from '../../www/musee/multi/blackjack.js';
import { debit } from '../manette/protocole.js';

export const PLACES = 4;
export const DELAIS = { mises: 10_000, tour: 20_000, fin: 6_000 };
const TAILLE_MAX = 64;
const RESERVE_MIN = 52; // sous une donne complète, on remélange
const ACTIONS = new Set(['miser', 'tirer', 'rester', 'doubler']);

const etatVide = () => ({ phase: 'mises', echeance: null, sabot: [], croupier: [], places: {}, tour: null, manche: 0 });

const envoyer = (ws, texte) => {
  try {
    if (ws.readyState === 1) ws.send(texte);
  } catch {
    // socket fermée entre-temps
  }
};

export class TableBlackjack {
  constructor(ctx, env, { paire = () => Object.values(new WebSocketPair()), repondre = (client) => new Response(null, { status: 101, webSocket: client }), horloge = Date.now, hasard = hasardUniforme } = {}) {
    this.ctx = ctx;
    this.env = env;
    this.paire = paire;
    this.repondre = repondre;
    this.horloge = horloge;
    this.hasard = hasard;
    this.etat = null;
    this.debits = new WeakMap();
  }

  async charger() {
    this.etat ??= (await this.ctx.storage.get('table')) ?? etatVide();
    return this.etat;
  }

  async sauver() {
    await this.ctx.storage.put('table', this.etat);
  }

  joueurs() {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === 1);
  }

  // ---------- Vue publique (la carte cachée du croupier ne part jamais avant son tour) ----------
  vue() {
    const e = this.etat;
    const cachee = e.phase === 'jeu';
    const croupier = cachee ? e.croupier.slice(0, 1) : e.croupier;
    const places = Object.entries(e.places).map(([n, p]) => ({ n: Number(n), nom: p.nom, mise: p.mise, cartes: p.cartes, total: valeur(p.cartes).total, statut: p.statut, doublee: p.double }));
    const reste = e.echeance ? Math.max(0, Math.round((e.echeance - this.horloge()) / 1000)) : null;
    return { t: 'etat', phase: e.phase, manche: e.manche, tour: e.tour, reste, croupier, croupierCache: cachee && e.croupier.length > 1, places };
  }

  diffuser(message) {
    const texte = JSON.stringify(message);
    for (const ws of this.joueurs()) envoyer(ws, texte);
  }

  async publier() {
    await this.sauver();
    this.diffuser(this.vue());
  }

  async planifier(delai) {
    this.etat.echeance = this.horloge() + delai;
    await this.ctx.storage.setAlarm(this.etat.echeance);
  }

  // ---------- Arrivée ----------
  async fetch() {
    const e = await this.charger();
    const presents = this.joueurs();
    if (presents.length >= PLACES) return new Response('table complète', { status: 409 });
    const pris = new Set(presents.map((ws) => ws.deserializeAttachment()?.n));
    const n = numeroLibre(pris, PLACES);
    const nom = tirerNom(new Set(Object.values(e.places).map((p) => p.nom)), this.hasard);
    const [client, serveur] = this.paire();
    this.ctx.acceptWebSocket(serveur);
    serveur.serializeAttachment({ n, nom });
    e.places[n] = { nom, mise: 0, cartes: [], statut: 'attend', double: false };
    envoyer(serveur, JSON.stringify({ t: 'bienvenue', n, nom, places: PLACES }));
    await this.publier();
    return this.repondre(client);
  }

  // ---------- Intentions des joueurs ----------
  async webSocketMessage(ws, donnees) {
    const texte = typeof donnees === 'string' ? donnees : new TextDecoder().decode(donnees);
    if (texte.length > TAILLE_MAX) return ws.close(1009, 'message trop gros');
    if (!this.debits.has(ws)) this.debits.set(ws, debit(5, this.horloge));
    if (!this.debits.get(ws)()) return undefined;
    let m;
    try {
      m = JSON.parse(texte);
    } catch {
      return undefined;
    }
    if (!m || !ACTIONS.has(m.t)) return undefined;
    const e = await this.charger();
    const n = ws.deserializeAttachment()?.n;
    const place = e.places[n];
    if (!place) return undefined;
    if (m.t === 'miser') return this.miser(place, m.m);
    if (e.phase !== 'jeu' || e.tour !== n || place.statut !== 'joue') return undefined;
    if (m.t === 'tirer') return this.tirer(place);
    if (m.t === 'doubler') return this.doubler(place);
    place.statut = 'reste';
    return this.suivant();
  }

  async miser(place, m) {
    const e = this.etat;
    if (e.phase !== 'mises' || place.mise > 0 || !miseValide(m)) return;
    place.mise = m;
    const parieurs = Object.values(e.places);
    if (parieurs.every((p) => p.mise > 0)) return this.donner();
    if (!e.echeance) await this.planifier(DELAIS.mises); // la première mise lance le compte à rebours
    return this.publier();
  }

  piocher() {
    return this.etat.sabot.pop();
  }

  async donner() {
    const e = this.etat;
    if (e.sabot.length < RESERVE_MIN) e.sabot = nouveauSabot(this.hasard);
    e.manche += 1;
    const enJeu = Object.entries(e.places).filter(([, p]) => p.mise > 0);
    for (const [, p] of enJeu) p.cartes = [this.piocher(), this.piocher()];
    e.croupier = [this.piocher(), this.piocher()];
    for (const [, p] of enJeu) p.statut = estBlackjack(p.cartes) ? 'blackjack' : 'joue';
    e.phase = 'jeu';
    e.tour = null;
    return this.suivant();
  }

  async tirer(place) {
    place.cartes.push(this.piocher());
    const total = valeur(place.cartes).total;
    if (total > 21) place.statut = 'saute';
    else if (total === 21) place.statut = 'reste';
    if (place.statut !== 'joue') return this.suivant();
    await this.planifier(DELAIS.tour);
    return this.publier();
  }

  async doubler(place) {
    if (place.cartes.length !== 2) return;
    place.mise *= 2;
    place.double = true;
    place.cartes.push(this.piocher());
    place.statut = sauteLaBanque(place.cartes) ? 'saute' : 'reste';
    return this.suivant();
  }

  // Au joueur suivant qui doit jouer, sinon au croupier.
  async suivant() {
    const e = this.etat;
    const ordre = Object.keys(e.places).map(Number).sort((a, b) => a - b);
    const prochain = ordre.find((n) => n > (e.tour ?? 0) && e.places[n].statut === 'joue');
    if (prochain) {
      e.tour = prochain;
      await this.planifier(DELAIS.tour);
      return this.publier();
    }
    return this.croupier();
  }

  async croupier() {
    const e = this.etat;
    e.phase = 'croupier';
    e.tour = null;
    const enJeu = Object.values(e.places).filter((p) => p.mise > 0);
    if (enJeu.some((p) => p.statut !== 'saute')) while (croupierTire(e.croupier)) e.croupier.push(this.piocher());
    const gains = {};
    for (const [n, p] of Object.entries(e.places)) if (p.mise > 0) gains[n] = gain(p.mise, p.cartes, e.croupier);
    e.phase = 'fin';
    await this.planifier(DELAIS.fin);
    await this.publier();
    this.diffuser({ t: 'resultat', manche: e.manche, croupier: e.croupier, total: valeur(e.croupier).total, gains });
  }

  // ---------- Délais ----------
  async alarm() {
    const e = await this.charger();
    if (!e.echeance || this.horloge() < e.echeance - 50) return undefined;
    e.echeance = null;
    if (e.phase === 'mises') return Object.values(e.places).some((p) => p.mise > 0) ? this.donner() : this.publier();
    if (e.phase === 'jeu') {
      // le joueur n'a pas joué à temps : il reste
      if (e.places[e.tour]) e.places[e.tour].statut = 'reste';
      return this.suivant();
    }
    // fin de manche : on remet la table aux mises
    for (const p of Object.values(e.places)) Object.assign(p, { mise: 0, cartes: [], statut: 'attend', double: false });
    Object.assign(e, { phase: 'mises', croupier: [], tour: null });
    return this.publier();
  }

  // ---------- Départ ----------
  async webSocketClose(ws) {
    const e = await this.charger();
    const n = ws.deserializeAttachment()?.n;
    try {
      ws.close(1000, 'au revoir');
    } catch {
      // déjà fermée
    }
    if (n === undefined || !e.places[n]) return undefined;
    delete e.places[n]; // la mise engagée est perdue, comme en salle
    if (Object.keys(e.places).length === 0) {
      this.etat = { ...etatVide(), sabot: e.sabot };
      await this.ctx.storage.deleteAlarm();
      return this.sauver();
    }
    if (e.phase === 'jeu' && e.tour === n) return this.suivant();
    if (e.phase === 'mises' && Object.values(e.places).every((p) => p.mise > 0)) return this.donner();
    return this.publier();
  }

  async webSocketError(ws) {
    return this.webSocketClose(ws);
  }
}

