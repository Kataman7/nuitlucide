#!/usr/bin/env node
// Vérification « comme le jury » d'un site déployé :
//   node test/outils/smoke.js https://notre-site.exemple
// Contrôle : HTML pour un navigateur, texte 80 colonnes pour curl (en < 10 s),
// API, santé, MCP, pages légales. Code de sortie 1 si un contrôle échoue.
// Seules nos propres adresses sont vérifiées : la cible est choisie dans une liste fixe.
const CIBLES = ['https://nuitlucide.fr', 'http://localhost:3000', 'http://127.0.0.1:3000'];
const demande = (process.argv[2] ?? process.env.PUBLIC_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const base = CIBLES.find((c) => c === demande);
if (!base) {
  console.error(`Adresse non prévue. Cibles : ${CIBLES.join(', ')}`);
  process.exit(2);
}
const results = [];

async function check(nom, fn) {
  const t0 = Date.now();
  try {
    await fn();
    results.push([true, nom, `${Date.now() - t0} ms`]);
  } catch (e) {
    results.push([false, nom, e.message]);
  }
}
const get = (path, headers = {}) => fetch(base + path, { headers, redirect: 'follow', signal: AbortSignal.timeout(10000) });
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

await check('Navigateur reçoit du HTML', async () => {
  const r = await get('/', { Accept: 'text/html', 'User-Agent': 'Mozilla/5.0' });
  assert(r.ok, `HTTP ${r.status}`);
  assert((r.headers.get('content-type') ?? '').includes('text/html'), r.headers.get('content-type'));
});
await check('curl reçoit du texte ≤ 80 colonnes (< 10 s)', async () => {
  const r = await get('/', { Accept: '*/*', 'User-Agent': 'curl/8.5.0' });
  assert(r.ok, `HTTP ${r.status}`);
  assert((r.headers.get('content-type') ?? '').startsWith('text/plain'), r.headers.get('content-type'));
  const txt = await r.text();
  assert(!/<html|<body|<div/i.test(txt), 'du HTML a fuité dans la version terminal');
  const trop = txt.split('\n').filter((l) => [...l].length > 80);
  assert(!trop.length, `${trop.length} ligne(s) > 80 colonnes`);
});
await check('Collections /api/musee', async () => assert((await (await get('/api/musee')).json()).oeuvres?.length > 0, 'aucune œuvre'));
await check('Santé /sante', async () => assert((await (await get('/sante')).json()).ok, 'ok=false'));
await check('MCP initialize', async () => {
  const r = await fetch(base + '/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smoke', version: '1' } } }),
    signal: AbortSignal.timeout(10000),
  });
  assert(r.ok, `HTTP ${r.status}`);
  assert((await r.text()).includes('serverInfo'), 'réponse MCP inattendue');
});
for (const p of ['/mentions-legales', '/confidentialite']) {
  await check(`Page légale ${p}`, async () => {
    const r = await get(p, { Accept: 'text/html' });
    assert(r.ok, `HTTP ${r.status}`);
    assert(!(await r.text()).includes('['), 'il reste des [crochets] à remplir');
  });
}

for (const [ok, nom, info] of results) console.log(`${ok ? '✅' : '❌'} ${nom} — ${info}`);
console.log(`\n${base} : ${results.filter((r) => r[0]).length}/${results.length} contrôles OK`);
process.exit(results.every((r) => r[0]) ? 0 : 1);
