// La progression gardée : où l'on était, les salles visitées, les souvenirs réveillés, dans le stockage du navigateur.
// À la visite suivante, « Reprendre ta visite ? » ramène à la même place avec ses souvenirs ; les lucioles, elles,
// sont déjà gardées par le moteur (nl-lucioles). Écrit au plus toutes les 5 s, et quand on quitte la page.

import { tr } from './textes.js';

export const CLE = 'nl-visite';
export const VERSION = 1;
// une visite de plus d'une semaine ne se reprend plus
export const DUREE_MAX = 7 * 24 * 3600 * 1000;
export const PERIODE = 5;

const liste = (t) => (Array.isArray(t) ? t.filter((v) => typeof v === 'string' && v.length <= 80).slice(0, 400) : []);

export function lireVisite(stockage, maintenant = Date.now()) {
  let v;
  try {
    v = JSON.parse(stockage?.getItem(CLE) ?? 'null');
  } catch {
    return null;
  }
  if (!v || v.v !== VERSION || !Number.isFinite(v.x) || !Number.isFinite(v.z)) return null;
  if (!Number.isFinite(v.quand) || maintenant - v.quand > DUREE_MAX) return null;
  return {
    v: VERSION,
    quand: v.quand,
    x: v.x,
    z: v.z,
    cap: Number.isFinite(v.cap) ? v.cap : 0,
    zone: typeof v.zone === 'string' ? v.zone : null,
    visitees: liste(v.visitees),
    reveillees: liste(v.reveillees),
  };
}

// une visite vaut d'être reprise si l'on a réveillé un souvenir ou passé la porte du hall
export const vautReprise = (v) => Boolean(v && (v.reveillees.length > 0 || v.visitees.some((z) => z !== 'hall')));

export function creerProgression({ stockage = globalThis.localStorage, suivi, maintenant = () => Date.now() } = {}) {
  let attente = 0;
  let actif = true;
  // la dernière place debout connue, et ce qui a déjà été écrit
  let x = Number.NaN;
  let z = 0;
  let cap = 0;
  let ecritX = Number.NaN;
  let ecritZ = 0;
  let ecritCompte = -1;
  const compte = () => suivi.visitees.size * 1000 + suivi.reveillees.size;

  const ecrire = () => {
    if (!actif || !Number.isFinite(x)) return false;
    const v = { v: VERSION, quand: maintenant(), x, z, cap, zone: suivi.zone, visitees: [...suivi.visitees], reveillees: [...suivi.reveillees] };
    try {
      stockage?.setItem(CLE, JSON.stringify(v));
    } catch {
      return false;
    }
    ecritX = x;
    ecritZ = z;
    ecritCompte = compte();
    return true;
  };

  return {
    // à chaque image : on retient la place debout (assis, on garde la dernière), on écrit toutes les 5 s si ça a changé
    maj(dt, px, pz, pcap, assis = false) {
      if (!assis) {
        x = px;
        z = pz;
        cap = pcap;
      }
      attente += dt;
      if (attente < PERIODE) return false;
      attente = 0;
      const bouge = !Number.isFinite(ecritX) || Math.abs(x - ecritX) + Math.abs(z - ecritZ) > 0.5;
      return bouge || compte() !== ecritCompte ? ecrire() : false;
    },
    ecrire,
    // « Nouvelle visite » : on oublie l'ancienne, la nouvelle s'écrira à son tour
    effacer() {
      try {
        stockage?.removeItem?.(CLE);
      } catch {
        // rien à effacer
      }
    },
    suspendre(v = true) {
      actif = !v;
    },
  };
}

// la question posée au retour : une plaque modale, deux réponses, « Reprendre » en premier
export function monterReprise({ doc = globalThis.document, visite, nomDe = (id) => id, surReprendre, surNouvelle, lang = 'fr' } = {}) {
  const T = (phrase, v) => tr(lang, phrase, v);
  const d = doc.createElement('dialog');
  d.className = 'nl-dialogue nl-reprise';
  d.setAttribute('aria-labelledby', 'nl-reprise-titre');
  d.setAttribute('aria-describedby', 'nl-reprise-texte');
  d.setAttribute('aria-modal', 'true');
  if (lang === 'en') d.lang = 'en';
  d.innerHTML = `<h2 id="nl-reprise-titre" class="nl-titre">${T('Reprendre ta visite ?')}</h2>
    <p id="nl-reprise-texte" class="nl-reprise-texte"></p>
    <p class="nl-actions">
      <button type="button" class="bouton-second" data-nouvelle>${T('Nouvelle visite')}</button>
      <button type="button" class="bouton" data-reprendre autofocus>${T('Reprendre')}</button>
    </p>`;
  const n = visite.reveillees.length;
  const debut = visite.zone ? T('Tu étais dans « {ou} »', { ou: nomDe(visite.zone) }) : T('Ta visite t’attend');
  const phrase =
    n > 1
      ? '{debut}, avec {n} souvenirs réveillés. Les lucioles retrouvées restent trouvées.'
      : '{debut}, avec {n} souvenir réveillé. Les lucioles retrouvées restent trouvées.';
  d.querySelector('.nl-reprise-texte').textContent = T(phrase, { debut, n });
  doc.body.append(d);
  let repondu = false;
  const repondre = (fn) => {
    if (repondu) return;
    repondu = true;
    if (typeof d.close === 'function') d.close();
    d.remove();
    fn?.(visite);
  };
  d.querySelector('[data-reprendre]').addEventListener('click', () => repondre(surReprendre));
  d.querySelector('[data-nouvelle]').addEventListener('click', () => repondre(surNouvelle));
  // Échap : on garde la visite neuve
  d.addEventListener('cancel', (e) => {
    e.preventDefault?.();
    repondre(surNouvelle);
  });
  d.addEventListener('keydown', (e) => e.stopPropagation());
  if (doc.pointerLockElement) doc.exitPointerLock?.();
  if (typeof d.showModal === 'function') d.showModal();
  else d.setAttribute('open', '');
  return {
    dialogue: d,
    get repondu() {
      return repondu;
    },
  };
}
