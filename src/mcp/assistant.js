// Assistant du site : le visiteur pose une question, Claude y répond en appelant NOTRE serveur MCP.
// C'est la démo du défi MCP sans rien installer : le jury voit chaque outil appelé, en direct.
//
// - Le connecteur MCP de l'API Claude (bêta « mcp-client-2025-11-20 ») se connecte lui-même à
//   `${PUBLIC_URL}/mcp` : il faut que le site soit en ligne et public.
// - La clé ANTHROPIC_API_KEY reste sur le serveur (fichier ~/app.env du VPS). Sans elle, la route
//   répond 503 et la page affiche simplement « assistant indisponible ».
// - Garde-fous de coût : Haiku 5.5, 1 024 jetons de réponse au plus, questions de 500 caractères,
//   historique de 6 messages, 12 questions par visiteur toutes les 10 minutes, 300 par jour en tout.
import Anthropic from '@anthropic-ai/sdk';

export const MODELE = 'claude-haiku-5-5';
export const BETA_MCP = 'mcp-client-2025-11-20';
export const SERVEUR = 'site';

export const SYSTEME = [
  'Tu es l’assistant de ce site, créé pendant la Nuit de l’Info 2026.',
  'Réponds en français, en trois phrases au plus, avec un ton simple et chaleureux.',
  'Pour toute question sur le contenu du site, utilise les outils MCP du site plutôt que ta mémoire, puis dis en une phrase ce que tu as consulté.',
  'Si la question ne concerne ni le site ni la Nuit de l’Info, réponds en une phrase et propose une question sur le site.',
].join(' ');

const MAX_QUESTION = 500;
const MAX_HISTORIQUE = 6;

// Historique envoyé par le navigateur → messages propres (rôles alternés, textes bornés).
export function versMessages(question, historique = []) {
  const q = String(question ?? '').trim();
  if (!q || q.length > MAX_QUESTION) return null;
  const passes = (Array.isArray(historique) ? historique : [])
    .filter((m) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.texte === 'string' && m.texte.trim())
    .slice(-MAX_HISTORIQUE)
    .map((m) => ({ role: m.role, content: m.texte.slice(0, 2000) }));
  while (passes.length && passes[0].role !== 'user') passes.shift();
  const messages = [];
  for (const m of passes) {
    if (messages.at(-1)?.role === m.role) messages.at(-1).content += `\n${m.content}`;
    else messages.push({ ...m });
  }
  if (messages.at(-1)?.role === 'user') messages.pop(); // la dernière question sans réponse est remplacée
  messages.push({ role: 'user', content: q });
  return messages;
}

// Réponse de l'API → étapes lisibles pour la page : outils appelés, résultats, texte final.
export function versEtapes(contenu = []) {
  const etapes = [];
  for (const bloc of contenu) {
    if (bloc.type === 'mcp_tool_use') {
      etapes.push({ type: 'outil', nom: bloc.name, entree: bloc.input ?? {} });
    } else if (bloc.type === 'mcp_tool_result') {
      const texte = (bloc.content ?? []).map((c) => c.text ?? '').join(' ').trim();
      etapes.push({ type: 'resultat', erreur: Boolean(bloc.is_error), apercu: texte.length > 280 ? `${texte.slice(0, 277)}…` : texte });
    } else if (bloc.type === 'text' && bloc.text.trim()) {
      etapes.push({ type: 'texte', texte: bloc.text.trim() });
    }
  }
  return etapes;
}

// Quotas en mémoire : par visiteur sur une fenêtre glissante, et un plafond par jour pour tout le site.
export function creerQuotas({ parVisiteur = 12, fenetreMs = 10 * 60 * 1000, parJour = 300, maintenant = Date.now } = {}) {
  const visiteurs = new Map();
  let jour = '';
  let total = 0;
  return (visiteur) => {
    const t = maintenant();
    const aujourdhui = new Date(t).toISOString().slice(0, 10);
    if (aujourdhui !== jour) {
      jour = aujourdhui;
      total = 0;
      visiteurs.clear();
    }
    if (total >= parJour) return 'jour';
    const recents = (visiteurs.get(visiteur) ?? []).filter((x) => t - x < fenetreMs);
    if (recents.length >= parVisiteur) return 'visiteur';
    recents.push(t);
    visiteurs.set(visiteur, recents);
    total += 1;
    return null;
  };
}

export function creerAssistant({
  cle = process.env.ANTHROPIC_API_KEY,
  urlMcp,
  client = cle ? new Anthropic({ apiKey: cle, maxRetries: 2, timeout: 20_000 }) : null,
  quotas = creerQuotas(),
  systeme = SYSTEME,
  logger,
} = {}) {
  return {
    actif: Boolean(client && urlMcp),
    async repondre(question, historique, visiteur) {
      const messages = versMessages(question, historique);
      if (!messages) return { statut: 400, erreur: `Question vide ou trop longue (${MAX_QUESTION} caractères au plus).` };
      const depasse = quotas(visiteur);
      if (depasse === 'visiteur') return { statut: 429, erreur: 'Beaucoup de questions d’un coup : réessayez dans quelques minutes.' };
      if (depasse === 'jour') return { statut: 429, erreur: 'L’assistant a assez parlé pour aujourd’hui. Revenez demain.' };
      const debut = Date.now();
      try {
        const r = await client.beta.messages.create({
          model: MODELE,
          max_tokens: 1024,
          betas: [BETA_MCP],
          output_config: { effort: 'low' },
          system: systeme,
          messages,
          mcp_servers: [{ type: 'url', url: urlMcp, name: SERVEUR }],
          tools: [{ type: 'mcp_toolset', mcp_server_name: SERVEUR }],
        });
        if (r.stop_reason === 'refusal') return { statut: 200, reponse: 'Je préfère ne pas répondre à cette question.', etapes: [], refus: true };
        const etapes = versEtapes(r.content);
        const reponse = etapes.filter((e) => e.type === 'texte').map((e) => e.texte).join('\n\n');
        return {
          statut: 200,
          reponse: reponse || 'Je n’ai pas trouvé de réponse.',
          etapes,
          duree: Date.now() - debut,
          jetons: { entree: r.usage?.input_tokens ?? 0, sortie: r.usage?.output_tokens ?? 0 },
        };
      } catch (e) {
        logger?.error('assistant', String(e?.message ?? e).slice(0, 300), { statut: e?.status });
        return { statut: 502, erreur: 'L’assistant ne répond pas pour le moment. Réessayez dans un instant.' };
      }
    },
  };
}
