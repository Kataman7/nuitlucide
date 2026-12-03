// Serveur MCP (Model Context Protocol) branché sur la même couche données
// que le site (défi « IA qu'à demander », Cyberg). Transport HTTP
// « streamable » sans état, sur POST /mcp : un assistant IA (Claude, ChatGPT,
// Cursor, modèle local…) peut chercher, consulter et ajouter des éléments.
// Ajoutez un outil par action utile du sujet national (réserver, signaler…).
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';

const asText = (data) => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] });

export function buildMcpServer({ store, logger }) {
  const server = new McpServer({ name: 'ndi-2026-app', version: '0.1.0' });

  server.registerTool(
    'rechercher',
    {
      title: 'Rechercher',
      description: "Cherche des éléments de l'application par mot-clé (titre, catégorie, description).",
      inputSchema: { requete: z.string().describe('Mots-clés, ex. « vélo »'), limite: z.number().int().min(1).max(50).optional() },
    },
    async ({ requete, limite }) => asText(store.search(requete, { limit: limite ?? 10 })),
  );

  server.registerTool(
    'consulter',
    {
      title: 'Consulter un élément',
      description: "Renvoie le détail d'un élément à partir de son identifiant.",
      inputSchema: { id: z.union([z.string(), z.number()]).describe("Identifiant de l'élément") },
    },
    async ({ id }) => {
      const it = store.get(id);
      return it ? asText(it) : { isError: true, content: [{ type: 'text', text: `Aucun élément ${id}` }] };
    },
  );

  server.registerTool(
    'ajouter',
    {
      title: 'Ajouter un élément',
      description: "Crée un nouvel élément dans l'application.",
      inputSchema: { titre: z.string().min(1), categorie: z.string().optional(), description: z.string().optional() },
    },
    async (data) => {
      const it = store.add(data);
      logger?.info('mcp', 'Élément ajouté via MCP', { itemId: it.id });
      return asText(it);
    },
  );

  server.registerResource(
    'statistiques',
    'app://statistiques',
    { title: "Statistiques de l'application", mimeType: 'application/json' },
    async (uri) => ({ contents: [{ uri: uri.href, text: JSON.stringify({ elements: store.count() }) }] }),
  );

  return server;
}

export function mountMcp(app, deps) {
  app.post('/mcp', async (req, res, next) => {
    try {
      const server = buildMcpServer(deps);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on('close', () => {
        transport.close();
        server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      err.component = 'mcp';
      next(err);
    }
  });
  const notAllowed = (_req, res) =>
    res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Méthode non autorisée : utilisez POST /mcp' }, id: null });
  app.get('/mcp', notAllowed);
  app.delete('/mcp', notAllowed);
}
