// Un dossier temporaire par test, effacé ensuite.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach } from 'vitest';

const temporaires = [];
export function dossierTemporaire() {
  const d = mkdtempSync(path.join(tmpdir(), 'nuit-'));
  temporaires.push(d);
  return d;
}
afterEach(() => {
  for (const d of temporaires.splice(0)) rmSync(d, { recursive: true, force: true });
});
