// Le guide-conservateur, côté page : le visiteur pose une question, la réponse arrive avec chaque
// outil MCP que Claude a appelé sur notre serveur (route POST /api/assistant). Le compteur collectif
// des souvenirs réveillés (GET /api/souvenirs) se met à jour quand le guide en réveille un.
//
// Usage, dans une page :
//   import { monterAssistant } from '/assistant.js';
//   monterAssistant(document.querySelector('#assistant'));
// Par-dessus la scène 3D (borne de la salle du guide) :
//   import { ouvrirGuide } from '/assistant.js';
//   const guide = ouvrirGuide({ oeuvre, onFermer }); // oeuvre éclairée { id, titre, annee, type }, facultative
//   guide.fermer();
// Événements sur window : « guide-ouvert » { oeuvre }, « guide-ferme », « guide-reveil » { id } et
// « visite-guidee » { code, titre, lien, oeuvres: [{ id, titre }] } quand le guide compose un parcours.
// Sans clé côté serveur, le panneau se ferme proprement (« assistant indisponible »).

// Quatre questions qui font appel à quatre outils différents. Elles ne nomment aucune œuvre : les
// collections peuvent changer sans les casser.
export const SUGGESTIONS = [
  'Que voit-on dans la salle Espace ?',
  'Raconte-moi une réussite bien réelle de l’Espace, avec sa source.',
  'Prépare-moi une visite sur l’entraide.',
  'Choisis un souvenir de l’Espace et réveille-le.',
];

// Les mêmes gestes, autour de l’œuvre que le visiteur éclaire.
export const suggestionsPour = ({ titre }) => [
  `Raconte-moi « ${titre} » : d’où vient ce souvenir ?`,
  `Réveille « ${titre} ».`,
  `Compose-moi une visite qui commence par « ${titre} ».`,
];

// L’œuvre éclairée vient du jeu : seuls un identifiant et un titre bornés sont gardés.
export function lireOeuvre(o) {
  if (typeof o?.id !== 'string' || typeof o.titre !== 'string' || !o.id.trim() || !o.titre.trim()) return null;
  return { id: o.id.slice(0, 80), titre: o.titre.slice(0, 120), annee: Number.isInteger(o.annee) ? o.annee : null, type: o.type === 'futur' ? 'futur' : 'reelle' };
}

// Garde invisible contre les robots (Turnstile de Cloudflare, vérifiée à l’edge). Elle ne bloque jamais
// le visiteur : le script n’est chargé que lorsqu’il écrit ou envoie une question, et sans jeton au bout
// du délai la question part quand même.
export const GARDE = {
  script: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
  cle: '0x4AAAAAAGekgc9jAyzyfniF', // clé de site du widget, publique par nature
  action: 'guide',
  attente: 2500,
};

function insererScript(doc, adresse) {
  return new Promise((fini) => {
    const script = doc.createElement('script');
    script.src = adresse;
    script.async = true;
    script.onload = () => fini(true);
    script.onerror = () => {
      script.remove();
      fini(false);
    };
    doc.head.append(script);
  });
}

export function creerGarde(element, { fenetre = globalThis.window, inserer = insererScript, attente = GARDE.attente } = {}) {
  const doc = element.ownerDocument;
  let chargement = null;
  let widget = null;
  let recevoir = () => {};

  function preparer() {
    chargement ??= (fenetre.turnstile ? Promise.resolve(true) : inserer(doc, GARDE.script)).then((charge) => {
      if (!charge) chargement = null; // un nouvel essai à la prochaine question
      return charge;
    });
    return chargement;
  }

  function dessiner() {
    const boite = doc.createElement('div');
    boite.hidden = true;
    element.append(boite);
    return fenetre.turnstile.render(boite, {
      sitekey: GARDE.cle,
      action: GARDE.action,
      execution: 'execute',
      callback: (jeton) => recevoir(jeton),
      'error-callback': () => {
        recevoir(null);
        return true; // erreur prise en charge : rien ne remonte au visiteur
      },
      'expired-callback': () => recevoir(null),
    });
  }

  async function executer() {
    if (!(await preparer()) || !fenetre.turnstile) return null;
    // Un jeton ne sert qu’une fois : le widget déjà dessiné repart de zéro.
    if (widget) fenetre.turnstile.reset(widget);
    else widget = dessiner();
    const recu = new Promise((ok) => {
      recevoir = ok;
    });
    fenetre.turnstile.execute(widget);
    return recu;
  }

  // Un jeton, ou null : script absent, erreur du widget ou délai dépassé.
  async function jeton() {
    let minuterie;
    const delai = new Promise((ok) => {
      minuterie = setTimeout(ok, attente, null);
    });
    try {
      return await Promise.race([executer(), delai]);
    } catch {
      return null;
    } finally {
      clearTimeout(minuterie);
    }
  }

  return { preparer, jeton };
}

const reduit = (fenetre) => Boolean(fenetre.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

// Entrée d'un outil en une ligne courte : chercher_oeuvre(texte: "vélo", limite: 3)
export function resumeEntree(entree = {}) {
  const parties = Object.entries(entree).map(([cle, valeur]) => `${cle}: ${JSON.stringify(valeur)}`);
  const texte = parties.join(', ');
  return texte.length > 120 ? `${texte.slice(0, 117)}…` : texte;
}

function ligne(doc, classe, texte) {
  const li = doc.createElement('li');
  li.className = classe;
  li.textContent = texte;
  return li;
}

// La ponctuation collée après une adresse n'en fait pas partie. Lue depuis la fin : une
// expression régulière ancrée sur « $ » repartirait de chaque caractère d'une longue suite.
const PONCTUATION = '.,;:!?)]';
function sansPonctuation(adresse) {
  let fin = adresse.length;
  while (fin > 0 && PONCTUATION.includes(adresse[fin - 1])) fin -= 1;
  return adresse.slice(0, fin);
}

// Texte de la réponse avec ses sources cliquables (adresses https seulement, jamais de HTML).
export function avecLiens(doc, element, texte) {
  const morceaux = String(texte).split(/(https:\/\/[^\s<>"«»]+)/);
  element.textContent = '';
  morceaux.forEach((morceau, i) => {
    if (i % 2 === 0) {
      element.append(morceau);
      return;
    }
    const adresse = sansPonctuation(morceau);
    const a = doc.createElement('a');
    a.href = adresse;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = adresse;
    element.append(a, morceau.slice(adresse.length));
  });
  return element;
}

export function monterAssistant(
  element,
  {
    fetchImpl = globalThis.fetch?.bind(globalThis),
    fenetre = globalThis.window,
    suggestions = SUGGESTIONS,
    compteur = true,
    pause = (ms) => new Promise((r) => setTimeout(r, ms)),
    garde = creerGarde(element, { fenetre }),
  } = {},
) {
  const doc = element.ownerDocument;
  element.classList.add('assistant');
  element.innerHTML = `<p class="assistant-compteur" role="status" hidden></p>
    <ol class="assistant-fil" aria-live="polite"></ol>
    <div class="assistant-suggestions"></div>
    <form class="assistant-formulaire">
      <label for="assistant-question">Ta question au conservateur</label>
      <input id="assistant-question" name="question" maxlength="500" autocomplete="off" required>
      <button type="submit">Demander</button>
    </form>`;
  const fil = element.querySelector('.assistant-fil');
  const formulaire = element.querySelector('form');
  const champ = element.querySelector('input');
  const bouton = element.querySelector('button');
  const affichage = element.querySelector('.assistant-compteur');
  const historique = [];
  const delai = reduit(fenetre) ? 0 : 280; // les étapes apparaissent une à une : on voit le guide travailler
  let lieu = null; // l’œuvre éclairée, quand le guide est ouvert dans le musée 3D

  function proposer(liste) {
    element.querySelector('.assistant-suggestions').replaceChildren(
      ...liste.map((s) => {
        const b = doc.createElement('button');
        b.type = 'button';
        b.textContent = s;
        b.addEventListener('click', () => {
          champ.value = s;
          formulaire.requestSubmit();
        });
        return b;
      }),
    );
  }
  proposer(suggestions);

  function situer(oeuvre) {
    lieu = lireOeuvre(oeuvre);
    proposer(lieu ? suggestionsPour(lieu) : suggestions);
    return lieu;
  }

  function ajouter(li) {
    fil.append(li);
    fil.scrollTop = fil.scrollHeight;
  }

  // La vérification se prépare à la première lettre : ouvrir le guide, même avec le curseur déjà dans
  // le champ, ne contacte personne d’autre que le musée.
  champ.addEventListener('input', () => void garde?.preparer(), { once: true });
  // Les lettres tapées restent dans le champ, quelle que soit la page qui porte le guide :
  // dans le musée 3D, elles ne font ni marcher le visiteur ni basculer sa lampe.
  champ.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') e.stopPropagation();
  });

  async function actualiserCompteur() {
    try {
      const r = await fetchImpl('/api/souvenirs');
      const corps = await r.json();
      if (!r.ok || !Number.isInteger(corps.total)) return;
      affichage.textContent = `Souvenirs réveillés par les visiteurs : ${corps.total}`;
      affichage.hidden = false;
      element.dispatchEvent(new fenetre.CustomEvent('souvenirs', { bubbles: true, detail: { total: corps.total } }));
    } catch {
      // Le compteur est un plus : sans lui, le guide répond quand même.
    }
  }

  // Ce que le guide a fait s’annonce au musée : la 3D peut allumer l’œuvre réveillée ou suivre la visite.
  const prevenir = (nom, detail) => element.dispatchEvent(new fenetre.CustomEvent(nom, { bubbles: true, detail }));
  function annoncer(etape) {
    if (etape.visite) prevenir('visite-guidee', etape.visite);
    else if (etape.nom === 'reveiller_souvenir' && etape.entree?.confirmer === true) prevenir('guide-reveil', { id: String(etape.entree.id ?? '') });
  }

  async function demander(question) {
    if (bouton.disabled) return;
    ajouter(ligne(doc, 'assistant-question', question));
    const attente = ligne(doc, 'assistant-attente', 'Le conservateur cherche dans ses réserves…');
    ajouter(attente);
    bouton.disabled = true;
    try {
      const jeton = garde ? await garde.jeton() : null;
      const r = await fetchImpl('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(jeton ? { 'X-Turnstile': jeton } : {}) },
        body: JSON.stringify({ question, historique: lieu ? [...historique, { role: 'contexte', oeuvre: lieu.id }] : historique }),
      });
      const corps = await r.json().catch(() => ({}));
      attente.remove();
      if (!r.ok) {
        ajouter(ligne(doc, 'assistant-erreur', corps.erreur ?? 'L’assistant ne répond pas.'));
        if (r.status === 503) formulaire.hidden = true;
        return;
      }
      let reveil = false;
      for (const e of corps.etapes ?? []) {
        if (e.type === 'outil') {
          reveil ||= e.nom === 'reveiller_souvenir';
          ajouter(ligne(doc, 'assistant-outil', `Outil MCP appelé : ${e.nom}(${resumeEntree(e.entree)})`));
        } else if (e.type === 'resultat') ajouter(avecLiens(doc, ligne(doc, e.erreur ? 'assistant-erreur' : 'assistant-resultat', ''), `Résultat : ${e.apercu || '(vide)'}`));
        else continue;
        annoncer(e);
        await pause(delai);
      }
      const texte = corps.reponse || 'Réponse illisible : réessaie.';
      ajouter(avecLiens(doc, ligne(doc, 'assistant-reponse', ''), texte));
      historique.push({ role: 'user', texte: question }, { role: 'assistant', texte });
      historique.splice(0, Math.max(0, historique.length - 6));
      if (reveil && compteur) await actualiserCompteur();
    } catch {
      attente.remove();
      ajouter(ligne(doc, 'assistant-erreur', 'Connexion perdue. Réessaie.'));
    } finally {
      bouton.disabled = false;
    }
  }

  formulaire.addEventListener('submit', (e) => {
    e.preventDefault();
    const question = champ.value.trim();
    if (!question || bouton.disabled) return;
    champ.value = '';
    void demander(question);
  });

  if (compteur) void actualiserCompteur();

  return { demander, historique, actualiserCompteur, situer };
}

// ---------- Le guide par-dessus la scène 3D ----------
// Une fenêtre modale : tant qu’elle est ouverte, le jeu ne reçoit ni le clavier ni la souris.
// Couleurs, tailles et traits : les jetons de /styles.css.
const STYLE_BORNE = `.guide-borne { width: min(40rem, calc(100vw - 2 * var(--e-4))); max-height: calc(100dvh - 2 * var(--e-4)); overflow: auto; padding: var(--e-5); background: var(--nuit-800); color: var(--lune); border: var(--trait) solid var(--nuit-500); border-radius: var(--rayon); }
.guide-borne::backdrop { background: var(--nuit-voile); }
.guide-borne-tete { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--e-3); }
.guide-borne-tete h2 { margin: 0; font-size: var(--t-titre-3); }
.guide-borne-contexte { margin: var(--e-3) 0 0; color: var(--lampe); }
.guide-borne .assistant-fil { max-height: 40dvh; overflow: auto; }
.guide-borne .assistant-formulaire { display: flex; flex-wrap: wrap; align-items: center; gap: var(--e-2); }
.guide-borne input { flex: 1 1 14rem; min-width: 0; }`;

// Sans geste du visiteur (touche Échap), le navigateur refuse : un clic sur la scène reprendra la souris.
function rendreSouris(element) {
  if (!element) return;
  Promise.resolve()
    .then(() => element.requestPointerLock?.())
    .catch(() => {});
}

function creerBorne(doc, { fenetre = doc.defaultView, ...options }) {
  if (!doc.querySelector('#guide-borne-style')) {
    const style = doc.createElement('style');
    style.id = 'guide-borne-style';
    style.textContent = STYLE_BORNE;
    doc.head.append(style);
  }
  const dialogue = doc.createElement('dialog');
  dialogue.className = 'guide-borne';
  dialogue.tabIndex = -1;
  dialogue.setAttribute('aria-labelledby', 'guide-borne-titre');
  dialogue.innerHTML = `<div class="guide-borne-tete">
      <h2 id="guide-borne-titre">Le conservateur</h2>
      <button type="button" class="guide-borne-fermer bouton-second">Retour au musée</button>
    </div>
    <p class="guide-borne-contexte" hidden></p>
    <div class="guide-borne-guide"></div>`;
  doc.body.append(dialogue);
  const assistant = monterAssistant(dialogue.querySelector('.guide-borne-guide'), { fenetre, ...options });
  const contexte = dialogue.querySelector('.guide-borne-contexte');
  let verrou = null; // l’élément qui tenait la souris avant l’ouverture
  let suite = null;
  const emettre = (nom, detail) => fenetre.dispatchEvent(new fenetre.CustomEvent(nom, { detail }));

  function ouvrir(oeuvre, onFermer) {
    const o = assistant.situer(oeuvre);
    contexte.hidden = !o;
    contexte.textContent = o ? `Dans ta lampe : « ${o.titre} »${o.annee ? ` (${o.annee})` : ''}` : '';
    suite = onFermer ?? null;
    if (!dialogue.open) {
      verrou = doc.pointerLockElement ?? null;
      if (verrou) doc.exitPointerLock?.();
      fenetre.dispatchEvent(new fenetre.Event('blur')); // les touches tenues sont relâchées : on ne marche plus
      dialogue.showModal();
      emettre('guide-ouvert', { oeuvre: o });
    }
    // Au doigt, on ne fait pas surgir le clavier : le visiteur choisit d’abord une question.
    (fenetre.matchMedia?.('(pointer: fine)').matches ? dialogue.querySelector('input') : dialogue).focus();
  }

  function fermer() {
    if (dialogue.open) dialogue.close();
  }

  dialogue.querySelector('.guide-borne-fermer').addEventListener('click', fermer);
  // Les lettres tapées restent dans la fenêtre : elles ne font pas marcher le visiteur.
  dialogue.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') e.stopPropagation();
  });
  dialogue.addEventListener('close', () => {
    emettre('guide-ferme');
    rendreSouris(verrou);
    verrou = null;
    const apres = suite;
    suite = null;
    apres?.();
  });

  return { element: dialogue, assistant, ouvrir, fermer };
}

const bornes = new WeakMap();

// Ouvre (ou remet au premier plan) le guide ; la conversation est gardée d’une ouverture à l’autre.
export function ouvrirGuide({ oeuvre = null, onFermer, doc = globalThis.document, ...options } = {}) {
  let borne = bornes.get(doc);
  if (!borne?.element.isConnected) {
    borne = creerBorne(doc, options);
    bornes.set(doc, borne);
  }
  borne.ouvrir(oeuvre, onFermer);
  return { element: borne.element, assistant: borne.assistant, fermer: borne.fermer };
}
