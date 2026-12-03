// @vitest-environment happy-dom
// Assistant côté page : www/assistant.js avec un faux fetch.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { monterAssistant, resumeEntree } from '../www/assistant.js';

const flush = () => new Promise((r) => setTimeout(r, 0));
const reponse = (status, corps) => Promise.resolve({ ok: status < 400, status, json: () => (corps === undefined ? Promise.reject(new Error('vide')) : Promise.resolve(corps)) });

function monter(fetchImpl, options = {}) {
  const element = document.createElement('div');
  document.body.append(element);
  const fenetre = { matchMedia: () => ({ matches: options.reduit ?? true }) };
  const assistant = monterAssistant(element, { fetchImpl, fenetre, pause: () => Promise.resolve(), ...options });
  const lignes = () => [...element.querySelectorAll('.assistant-fil li')].map((li) => `${li.className}|${li.textContent}`);
  return { element, assistant, lignes };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('assistant côté page', () => {
  it('résume l’entrée d’un outil en une ligne', () => {
    expect(resumeEntree({ q: 'vélo', limite: 3 })).toBe('q: "vélo", limite: 3');
    expect(resumeEntree()).toBe('');
    expect(resumeEntree({ t: 'x'.repeat(200) })).toHaveLength(118);
  });

  it('affiche chaque outil MCP appelé, son résultat puis la réponse, et garde l’historique', async () => {
    const fetchImpl = vi.fn(() => reponse(200, {
      reponse: 'Il y a un vélo.',
      etapes: [
        { type: 'outil', nom: 'rechercher', entree: { q: 'vélo' } },
        { type: 'resultat', erreur: false, apercu: '1 élément' },
        { type: 'resultat', erreur: true, apercu: '' },
        { type: 'texte', texte: 'Il y a un vélo.' },
      ],
    }));
    const { element, assistant, lignes } = monter(fetchImpl, { suggestions: ['Que trouve-t-on ici ?'] });
    element.querySelector('input').value = '  Un vélo ?  ';
    element.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    await flush();
    expect(lignes()).toEqual([
      'assistant-question|Un vélo ?',
      'assistant-outil|Outil MCP appelé : rechercher(q: "vélo")',
      'assistant-resultat|Résultat : 1 élément',
      'assistant-erreur|Résultat : (vide)',
      'assistant-reponse|Il y a un vélo.',
    ]);
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ question: 'Un vélo ?', historique: [] });
    expect(assistant.historique).toEqual([{ role: 'user', texte: 'Un vélo ?' }, { role: 'assistant', texte: 'Il y a un vélo.' }]);

    // Suggestion : remplit et envoie. L'historique ne garde que les 6 derniers messages.
    element.querySelector('form').requestSubmit = function () { this.dispatchEvent(new Event('submit', { cancelable: true })); };
    for (let i = 0; i < 3; i++) {
      element.querySelector('.assistant-suggestions button').click();
      await flush();
      await flush();
    }
    expect(JSON.parse(fetchImpl.mock.calls[1][1].body).question).toBe('Que trouve-t-on ici ?');
    expect(assistant.historique).toHaveLength(6);
    expect(element.querySelector('button[type="submit"]').disabled).toBe(false);
  });

  it('ignore une question vide et marque une pause entre les étapes si le mouvement est permis', async () => {
    const pause = vi.fn(() => Promise.resolve());
    const fetchImpl = vi.fn(() => reponse(200, { reponse: 'R', etapes: [{ type: 'outil', nom: 'o', entree: {} }] }));
    const { element } = monter(fetchImpl, { reduit: false, pause });
    element.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    expect(fetchImpl).not.toHaveBeenCalled();
    await monter(fetchImpl, { reduit: false, pause }).assistant.demander('Q');
    expect(pause).toHaveBeenCalledWith(280);
  });

  it('dit pourquoi ça échoue : refus, clé absente, réponse illisible, réseau coupé', async () => {
    const quota = monter(() => reponse(429, { erreur: 'Trop de questions.' }));
    await quota.assistant.demander('Q');
    expect(quota.lignes().at(-1)).toBe('assistant-erreur|Trop de questions.');

    const sansCle = monter(() => reponse(503, {}));
    await sansCle.assistant.demander('Q');
    expect(sansCle.lignes().at(-1)).toBe('assistant-erreur|L’assistant ne répond pas.');
    expect(sansCle.element.querySelector('form').hidden).toBe(true);

    const illisible = monter(() => reponse(200, undefined));
    await illisible.assistant.demander('Q');
    expect(illisible.lignes().at(-1)).toBe('assistant-reponse|Réponse illisible : réessayez.');

    const coupe = monter(() => Promise.reject(new Error('réseau')));
    await coupe.assistant.demander('Q');
    expect(coupe.lignes().at(-1)).toBe('assistant-erreur|Connexion perdue. Réessayez.');
  });
});
