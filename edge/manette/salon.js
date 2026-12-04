// Un salon de manette = un Durable Object, créé près de l'écran qui l'ouvre.
// Les sockets sont « hibernables » : entre deux messages, le salon ne coûte rien,
// et l'état utile (rôle, numéro du téléphone, prochain numéro) voyage avec chaque socket.
import { TAILLE_MAX_ECRAN, TAILLE_MAX_MESSAGE, TELEPHONES_MAX, codeValide, debit, lireEcran, lireTelephone, tropGros } from './protocole.js';

const envoyer = (ws, message) => {
  try {
    if (ws.readyState === 1) ws.send(JSON.stringify(message));
  } catch {
    // socket déjà fermée : rien à faire
  }
};
const fermer = (ws, code, raison) => {
  try {
    ws.close(code, raison);
  } catch {
    // déjà fermée
  }
};

const nouvellePaire = () => Object.values(new WebSocketPair());
const reponseSocket = (client) => new Response(null, { status: 101, webSocket: client });

export class SalonManette {
  constructor(ctx, env, { paire = nouvellePaire, repondre = reponseSocket, horloge = Date.now } = {}) {
    this.ctx = ctx;
    this.env = env;
    this.paire = paire;
    this.repondre = repondre;
    this.horloge = horloge;
    this.debits = new WeakMap();
  }

  ecran() {
    return this.ctx.getWebSockets('ecran')[0];
  }

  telephones() {
    return this.ctx.getWebSockets('telephone');
  }

  async fetch(requete) {
    const url = new URL(requete.url);
    const role = url.searchParams.get('role');
    const code = url.searchParams.get('code');
    if (role === 'ecran' && this.ecran()) return new Response('salon déjà pris', { status: 409 });
    const [client, serveur] = this.paire();
    if (role === 'ecran') this.ouvrirEcran(serveur, code);
    else if (role === 'telephone') this.rejoindre(serveur, code);
    else this.refuser(serveur, 'role inconnu');
    return this.repondre(client);
  }

  ouvrirEcran(ws, code) {
    this.ctx.acceptWebSocket(ws, ['ecran']);
    ws.serializeAttachment({ role: 'ecran', code, suivant: 1 });
    envoyer(ws, { t: 'salon', code });
  }

  rejoindre(ws, code) {
    const ecran = this.ecran();
    let erreur = null;
    if (!codeValide(code)) erreur = 'code-invalide';
    else if (!ecran) erreur = 'salon-inconnu';
    else if (this.telephones().length >= TELEPHONES_MAX) erreur = 'salon-plein';
    if (erreur) return this.refuser(ws, erreur, { t: 'erreur', raison: erreur });
    const etat = ecran.deserializeAttachment();
    const numero = etat.suivant;
    ecran.serializeAttachment({ ...etat, suivant: numero + 1 });
    this.ctx.acceptWebSocket(ws, ['telephone']);
    ws.serializeAttachment({ role: 'telephone', numero });
    envoyer(ws, { t: 'pret', numero });
    envoyer(ecran, { t: 'telephone', numero, etat: 'connecte' });
  }

  // Socket acceptée sans hibernation, le temps de dire pourquoi on la ferme.
  refuser(ws, raison, message) {
    ws.accept();
    if (message) envoyer(ws, message);
    fermer(ws, 1008, raison);
  }

  webSocketMessage(ws, donnees) {
    const qui = ws.deserializeAttachment();
    if (tropGros(donnees, qui?.role === 'ecran' ? TAILLE_MAX_ECRAN : TAILLE_MAX_MESSAGE)) return fermer(ws, 1009, 'message trop gros');
    if (qui?.role === 'ecran') {
      // une vibration, ou les boutons de la manette contextuelle, pour chaque téléphone du salon
      const message = lireEcran(donnees);
      if (message) for (const tel of this.telephones()) envoyer(tel, message);
      return undefined;
    }
    if (!this.debits.has(ws)) this.debits.set(ws, debit(undefined, this.horloge));
    if (!this.debits.get(ws)()) return undefined;
    const message = lireTelephone(donnees);
    const ecran = this.ecran();
    if (message && ecran) envoyer(ecran, { ...message, n: qui.numero });
    return undefined;
  }

  webSocketClose(ws) {
    const qui = ws.deserializeAttachment();
    if (qui?.role === 'ecran') {
      for (const tel of this.telephones()) {
        envoyer(tel, { t: 'fin' });
        fermer(tel, 1000, 'ecran parti');
      }
    } else if (qui?.role === 'telephone') {
      const ecran = this.ctx.getWebSockets('ecran').find((e) => e !== ws);
      if (ecran) envoyer(ecran, { t: 'telephone', numero: qui.numero, etat: 'parti' });
    }
    fermer(ws, 1000, 'au revoir');
  }

  webSocketError(ws) {
    this.webSocketClose(ws);
  }
}
