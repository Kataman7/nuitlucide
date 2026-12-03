import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CACHE_IMMUABLE, envoyer, lireArguments, lireEnv, listerFichiers, nomVersionne, principal, televerseurR2, typeContenu } from '../../edge/medias.js';

const dossiers = [];
afterEach(() => {
  for (const d of dossiers.splice(0)) rmSync(d, { recursive: true, force: true });
});

function medias() {
  const racine = mkdtempSync(path.join(tmpdir(), 'medias-'));
  dossiers.push(racine);
  mkdirSync(path.join(racine, '3d', 'lightmaps'), { recursive: true });
  writeFileSync(path.join(racine, '3d', 'hall.glb'), 'GLB');
  writeFileSync(path.join(racine, '3d', 'lightmaps', 'hall.ktx2'), 'KTX');
  writeFileSync(path.join(racine, '3d', '.cache'), 'x');
  return racine;
}

const fauxR2 = () => {
  const envois = [];
  const fetchImpl = vi.fn(async (url, init) => {
    envois.push({ url, init });
    return Response.json({ success: true });
  });
  return { envois, fetchImpl };
};
const muet = () => ({ log: vi.fn(), error: vi.fn() });

describe('médias sur R2', () => {
  it('donne un type et un nom versionné par le contenu', () => {
    expect(typeContenu('hall.glb')).toBe('model/gltf-binary');
    expect(typeContenu('lm.KTX2')).toBe('image/ktx2');
    expect(typeContenu('inconnu.xyz')).toBe('application/octet-stream');
    const a = nomVersionne('lightmaps/hall.ktx2', 'A', '3d/');
    expect(a).toMatch(/^3d\/lightmaps\/hall\.[0-9a-f]{10}\.ktx2$/);
    expect(nomVersionne('lightmaps/hall.ktx2', 'B', '3d/')).not.toBe(a);
    expect(nomVersionne('lightmaps/hall.ktx2', 'A', '3d/')).toBe(a);
  });

  it('lit un fichier d’environnement sans rien afficher', () => {
    expect(lireEnv('# note\nA=1\nexport B="deux"\r\nC = \'trois\'\nminuscule=4\n=5\nRIEN\n')).toEqual({ A: '1', B: 'deux', C: 'trois' });
  });

  it('liste les fichiers d’un dossier avec leur chemin relatif, sans les fichiers cachés', () => {
    const racine = medias();
    const liste = listerFichiers([path.join(racine, '3d'), path.join(racine, '3d', 'hall.glb')]);
    expect(liste.map((f) => f.relatif)).toEqual(['hall.glb', 'lightmaps/hall.ktx2', 'hall.glb']);
  });

  it('lit les options de la ligne de commande', () => {
    expect(lireArguments(['a', '--prefixe', '3d', '--manifeste', 'm.json', '--essai', 'b'])).toEqual({ entrees: ['a', 'b'], prefixe: '3d/', manifeste: 'm.json', essai: true });
    expect(lireArguments(['--prefixe'])).toEqual({ entrees: [], prefixe: '', manifeste: null, essai: false });
  });

  it('envoie à R2 avec un cache d’un an, et refuse en clair un échec', async () => {
    const { envois, fetchImpl } = fauxR2();
    await televerseurR2({ compte: 'C', jeton: 'J', fetchImpl })('3d/salle des pas.glb', Buffer.from('x'), 'model/gltf-binary');
    expect(envois[0].url).toBe('https://api.cloudflare.com/client/v4/accounts/C/r2/buckets/nuitlucide-medias/objects/3d/salle%20des%20pas.glb');
    expect(envois[0].init.headers).toEqual({ Authorization: 'Bearer J', 'Content-Type': 'model/gltf-binary', 'Cache-Control': CACHE_IMMUABLE });
    const refus = televerseurR2({ compte: 'C', jeton: 'J', fetchImpl: async () => Response.json({ success: false, errors: [{ message: 'quota' }] }, { status: 403 }) });
    await expect(refus('x.glb', Buffer.from('x'), 'model/gltf-binary')).rejects.toThrow(/x\.glb \(403\) : quota/);
    const muetR2 = televerseurR2({ compte: 'C', jeton: 'J', fetchImpl: async () => new Response('pas du json', { status: 500 }) });
    await expect(muetR2('y.glb', Buffer.from('y'), 'model/gltf-binary')).rejects.toThrow(/y\.glb \(500\)/);
  });

  it('n’envoie pas deux fois ce qui est déjà en ligne, et n’envoie rien en essai', async () => {
    const racine = medias();
    const fichiers = listerFichiers([path.join(racine, '3d')]);
    const televerser = vi.fn(async () => {});
    const premier = await envoyer({ fichiers, prefixe: '3d/', televerser });
    expect(televerser).toHaveBeenCalledTimes(2);
    expect(premier.manifeste['hall.glb']).toMatch(/^https:\/\/medias\.nuitlucide\.fr\/3d\/hall\.[0-9a-f]{10}\.glb$/);
    const second = await envoyer({ fichiers, prefixe: '3d/', televerser, deja: premier.manifeste });
    expect(televerser).toHaveBeenCalledTimes(2);
    expect(second.journal[0]).toMatch(/déjà en ligne/);
    const essai = await envoyer({ fichiers, televerser, essai: true });
    expect(televerser).toHaveBeenCalledTimes(2);
    expect(essai.journal[0]).toMatch(/essai/);
  });

  it('en ligne de commande : envoie, écrit le manifeste, le relit', async () => {
    const racine = medias();
    const envFichier = path.join(racine, 'cles.env');
    writeFileSync(envFichier, 'CLOUDFLARE_API_TOKEN=jeton\nCLOUDFLARE_ACCOUNT_ID=compte\n');
    const manifeste = path.join(racine, 'medias.json');
    const { envois, fetchImpl } = fauxR2();
    const args = [path.join(racine, '3d'), '--prefixe', '3d', '--manifeste', manifeste];
    expect(await principal(args, { env: { NDI_EDGE_ENV: envFichier }, sortie: muet(), fetchImpl })).toBe(0);
    expect(envois).toHaveLength(2);
    expect(envois[0].init.headers.Authorization).toBe('Bearer jeton');
    const ecrit = JSON.parse(readFileSync(manifeste, 'utf8'));
    expect(Object.keys(ecrit)).toEqual(['hall.glb', 'lightmaps/hall.ktx2']);
    expect(await principal(args, { env: { NDI_EDGE_ENV: envFichier }, sortie: muet(), fetchImpl })).toBe(0);
    expect(envois).toHaveLength(2);
  });

  it('en ligne de commande : explique l’usage et exige les clés hors essai', async () => {
    const sortie = muet();
    expect(await principal([], { env: {}, sortie })).toBe(2);
    expect(await principal(['x'], { env: {}, sortie })).toBe(2);
    expect(sortie.error).toHaveBeenCalledTimes(2);
    const racine = medias();
    expect(await principal([path.join(racine, '3d'), '--essai'], { env: {}, sortie })).toBe(0);
  });
});
