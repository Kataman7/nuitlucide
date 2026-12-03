// Le guide-conservateur, côté page : le visiteur pose une question, la réponse arrive avec chaque
// outil MCP que Claude a appelé sur notre serveur (route POST /api/assistant). Le compteur collectif
// des souvenirs réveillés (GET /api/souvenirs) se met à jour quand le guide en réveille un.
//
// Usage :
//   import { monterAssistant } from '/assistant.js';
//   monterAssistant(document.querySelector('#assistant'));
// Sans clé côté serveur, le panneau se ferme proprement (« assistant indisponible »).

// Quatre questions qui font appel à quatre outils différents.
export const SUGGESTIONS = [
  'Que voit-on dans la salle Espace ?',
  'Raconte-moi la première image d’un trou noir, avec ta source.',
  'Prépare-moi une visite sur l’entraide.',
  'Choisis un souvenir du futur dans l’Espace et réveille-le.',
];

// Garde invisible contre les robots (Turnstile de Cloudflare, vérifiée à l’edge). Elle ne bloque jamais
// le visiteur : le script n’est chargé qu’à sa première interaction avec le guide, et sans jeton au bout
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
      if (!charge) chargement = null; // un nouvel essai à la prochaine interaction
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

// Texte de la réponse avec ses sources cliquables (adresses https seulement, jamais de HTML).
export function avecLiens(doc, element, texte) {
  const morceaux = String(texte).split(/(https:\/\/[^\s<>"«»]+)/);
  element.textContent = '';
  morceaux.forEach((morceau, i) => {
    if (i % 2 === 0) {
      element.append(morceau);
      return;
    }
    const adresse = morceau.replace(/[.,;:!?)\]]+$/, '');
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

  for (const s of suggestions) {
    const b = doc.createElement('button');
    b.type = 'button';
    b.textContent = s;
    b.addEventListener('click', () => {
      champ.value = s;
      formulaire.requestSubmit();
    });
    element.querySelector('.assistant-suggestions').append(b);
  }

  champ.addEventListener('focus', () => void garde?.preparer());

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

  async function demander(question) {
    if (bouton.disabled) return;
    fil.append(ligne(doc, 'assistant-question', question));
    const attente = ligne(doc, 'assistant-attente', 'Le conservateur cherche dans ses réserves…');
    fil.append(attente);
    bouton.disabled = true;
    try {
      const jeton = garde ? await garde.jeton() : null;
      const r = await fetchImpl('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(jeton ? { 'X-Turnstile': jeton } : {}) },
        body: JSON.stringify({ question, historique }),
      });
      const corps = await r.json().catch(() => ({}));
      attente.remove();
      if (!r.ok) {
        fil.append(ligne(doc, 'assistant-erreur', corps.erreur ?? 'L’assistant ne répond pas.'));
        if (r.status === 503) formulaire.hidden = true;
        return;
      }
      let reveil = false;
      for (const e of corps.etapes ?? []) {
        if (e.type === 'outil') {
          reveil ||= e.nom === 'reveiller_souvenir';
          fil.append(ligne(doc, 'assistant-outil', `Outil MCP appelé : ${e.nom}(${resumeEntree(e.entree)})`));
        } else if (e.type === 'resultat') fil.append(ligne(doc, e.erreur ? 'assistant-erreur' : 'assistant-resultat', `Résultat : ${e.apercu || '(vide)'}`));
        else continue;
        await pause(delai);
      }
      const texte = corps.reponse || 'Réponse illisible : réessaie.';
      fil.append(avecLiens(doc, ligne(doc, 'assistant-reponse', ''), texte));
      historique.push({ role: 'user', texte: question }, { role: 'assistant', texte });
      historique.splice(0, Math.max(0, historique.length - 6));
      if (reveil && compteur) await actualiserCompteur();
    } catch {
      attente.remove();
      fil.append(ligne(doc, 'assistant-erreur', 'Connexion perdue. Réessaie.'));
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

  return { demander, historique, actualiserCompteur };
}
