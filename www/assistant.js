// Assistant du site, côté page : le visiteur pose une question, la réponse arrive avec
// chaque outil MCP que Claude a appelé sur notre serveur (route POST /api/assistant).
//
// Usage :
//   import { monterAssistant } from '/assistant.js';
//   monterAssistant(document.querySelector('#assistant'), { suggestions: ['Que trouve-t-on sur ce site ?'] });
// Sans clé côté serveur, le panneau se ferme proprement (« assistant indisponible »).

const reduit = (fenetre) => Boolean(fenetre.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

// Entrée d'un outil en une ligne courte : rechercher(q: "vélo", limite: 3)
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

export function monterAssistant(
  element,
  { fetchImpl = globalThis.fetch?.bind(globalThis), fenetre = globalThis.window, suggestions = [], pause = (ms) => new Promise((r) => setTimeout(r, ms)) } = {},
) {
  const doc = element.ownerDocument;
  element.classList.add('assistant');
  element.innerHTML = `<ol class="assistant-fil" aria-live="polite"></ol>
    <div class="assistant-suggestions"></div>
    <form class="assistant-formulaire">
      <label for="assistant-question">Votre question</label>
      <input id="assistant-question" name="question" maxlength="500" autocomplete="off" required>
      <button type="submit">Demander</button>
    </form>`;
  const fil = element.querySelector('.assistant-fil');
  const formulaire = element.querySelector('form');
  const champ = element.querySelector('input');
  const bouton = element.querySelector('button');
  const historique = [];
  const delai = reduit(fenetre) ? 0 : 280; // les étapes apparaissent une à une : on voit l'IA travailler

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

  async function demander(question) {
    fil.append(ligne(doc, 'assistant-question', question));
    const attente = ligne(doc, 'assistant-attente', 'L’assistant consulte le site…');
    fil.append(attente);
    bouton.disabled = true;
    try {
      const r = await fetchImpl('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, historique }),
      });
      const corps = await r.json().catch(() => ({}));
      attente.remove();
      if (!r.ok) {
        fil.append(ligne(doc, 'assistant-erreur', corps.erreur ?? 'L’assistant ne répond pas.'));
        if (r.status === 503) formulaire.hidden = true;
        return;
      }
      for (const e of corps.etapes ?? []) {
        if (e.type === 'outil') fil.append(ligne(doc, 'assistant-outil', `Outil MCP appelé : ${e.nom}(${resumeEntree(e.entree)})`));
        else if (e.type === 'resultat') fil.append(ligne(doc, e.erreur ? 'assistant-erreur' : 'assistant-resultat', `Résultat : ${e.apercu || '(vide)'}`));
        else continue;
        await pause(delai);
      }
      const texte = corps.reponse || 'Réponse illisible : réessayez.';
      fil.append(ligne(doc, 'assistant-reponse', texte));
      historique.push({ role: 'user', texte: question }, { role: 'assistant', texte });
      historique.splice(0, Math.max(0, historique.length - 6));
    } catch {
      attente.remove();
      fil.append(ligne(doc, 'assistant-erreur', 'Connexion perdue. Réessayez.'));
    } finally {
      bouton.disabled = false;
    }
  }

  formulaire.addEventListener('submit', (e) => {
    e.preventDefault();
    const question = champ.value.trim();
    if (!question) return;
    champ.value = '';
    demander(question);
  });

  return { demander, historique };
}
