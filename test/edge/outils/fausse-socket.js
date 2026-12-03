// Fausse socket d'un Durable Object hibernable (pièce jointe, accept, envoi, fermeture),
// partagée par les tests du relais de la manette et du musée partagé.
export class FausseSocket {
  constructor({ ouverte = false } = {}) {
    this.recus = [];
    this.readyState = ouverte ? 1 : 0;
    this.piece = null;
    this.fermeture = null;
  }
  accept() {
    this.readyState = 1;
  }
  send(texte) {
    if (this.readyState !== 1) throw new Error('fermée');
    this.recus.push(JSON.parse(texte));
  }
  close(code, raison) {
    if (this.readyState === 3) throw new Error('déjà fermée');
    this.readyState = 3;
    this.fermeture = { code, raison };
  }
  serializeAttachment(v) {
    this.piece = structuredClone(v);
  }
  deserializeAttachment() {
    return this.piece;
  }
  dernier(type) {
    return this.recus.filter((m) => m.t === type).at(-1);
  }
}
