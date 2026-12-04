// Le musée partagé comme module de l'API du moteur (www/musee/moteur/modules.js) :
//   jeu.brancher({ nom: 'multi', charger: () => import('/musee/multi/module.js') })
// monter(ctx) branche le client ; surImage(dt, ctx) le fait avancer à chaque image et dit au
// moteur, qui rend à la demande, quand d'autres lucioles bougent ; demonter() le retire.
import * as THREE from 'three';
import { brancherMulti } from './multi.js';
import { EMOTES } from './protocole.js';
import { urlVeilleur } from './veilleur.js';

// les chargeurs GLB (meshopt, KTX2) et l'éclairage par la lampe du moteur, demandés seulement s'il y a un Veilleur
export const URL_ASSETS = '/musee/moteur/assets.js';
export const URL_TORCHE = '/musee/moteur/torche.js';
const importer = (url) => import(/* @vite-ignore */ url);
// le manifeste de l'atelier où le Veilleur est arrivé (v14), lu si celui du moteur ne l'a pas encore
export const MANIFESTE_VEILLEUR = 'https://medias.nuitlucide.fr/3d/manifeste.04fc8535f4.json';
const lireJson = (url) => globalThis.fetch(url).then((r) => (r.ok ? r.json() : null));

/** Le Veilleur de l'atelier (scène du GLB) et de quoi l'éclairer, ou null s'il n'est pas dans le manifeste. */
export async function chargerVeilleur(ctx, imp = importer, lire = lireJson) {
  // pas de manifeste (téléphone, où le moteur ne charge pas les modèles de l'atelier) : les silhouettes suffisent
  const manifeste = await ctx.manifeste;
  if (!manifeste || !ctx.renderer) return null;
  const url = urlVeilleur(manifeste) ?? urlVeilleur(await lire(MANIFESTE_VEILLEUR));
  if (!url) return null;
  const [{ creerChargeurs }, { installerTorche }] = await Promise.all([imp(URL_ASSETS), imp(URL_TORCHE)]);
  const chargeurs = await creerChargeurs(ctx.renderer);
  const gltf = await chargeurs.gltf.loadAsync(url);
  return { modele: gltf.scene, eclairer: (materiau) => installerTorche(materiau, ctx.torche) };
}

/** 'salut', 2, 'signe-2' ou '2' → le nom du signe, sinon null. */
export function signeDe(s) {
  if (EMOTES.includes(s)) return s;
  const n = Number(String(s ?? '').replace(/^signe-/, ''));
  return Number.isInteger(n) && n >= 1 && n <= EMOTES.length ? EMOTES[n - 1] : null;
}

export const DUREE_OEUVRES = 2000;

export function creerModuleMulti({ brancher = brancherMulti, doc = globalThis.document, fenetre = globalThis.window, horloge = () => globalThis.performance.now(), veilleur = chargerVeilleur } = {}) {
  let multi = null;
  let rappel = null;
  let desabonner = null;
  let eclairer = null;
  // ctx.oeuvres() reconstruit sa liste à chaque appel : on la garde 2 s
  let oeuvres = null;
  let lueA = -Infinity;
  const oeuvresDe = (ctx) => {
    const t = horloge();
    if (!oeuvres || t - lueA >= DUREE_OEUVRES) {
      oeuvres = ctx.oeuvres?.() ?? [];
      lueA = t;
    }
    return oeuvres;
  };
  return {
    nom: 'multi',
    monter(ctx) {
      multi = brancher({
        THREE,
        scene: ctx.scene,
        camera: ctx.camera,
        doc,
        fenetre,
        calme: ctx.calme,
        tactile: Boolean(doc?.body?.classList?.contains('tactile')),
        // le cap et le regard du joueur, lus à chaque image
        etat: {
          get yaw() {
            return ctx.joueur.cap;
          },
          get pitch() {
            return ctx.joueur.regard;
          },
        },
        torche: ctx.torche,
        oeuvres: () => oeuvresDe(ctx),
        reveil: ctx.reveiller ? { maj: (id) => ctx.reveiller(id) } : undefined,
        torchesAutres: ctx.torchesAutres,
        veilleur: () =>
          veilleur(ctx).then((v) => {
            eclairer = v?.eclairer ?? null;
            return v?.modele ?? null;
          }),
        eclairer: (materiau) => eclairer?.(materiau),
        surImage: (f) => {
          rappel = f;
        },
      });
      // les signes envoyés par la manette (boutons signe-1 à signe-4)
      // surSigne rend une fonction de désabonnement, appelée au démontage
      desabonner = ctx.entrees?.surSigne?.((s) => {
        const e = signeDe(s);
        if (e) multi?.signe(e);
      });
    },
    surImage() {
      return Boolean(rappel?.());
    },
    demonter() {
      if (typeof desabonner === 'function') desabonner();
      desabonner = null;
      multi?.arreter();
      multi = null;
      rappel = null;
    },
  };
}

export default creerModuleMulti;
