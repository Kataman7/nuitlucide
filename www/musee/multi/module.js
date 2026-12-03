// Le musée partagé comme module de l'API du moteur (www/musee/moteur/modules.js) :
//   jeu.brancher({ nom: 'multi', charger: () => import('/musee/multi/module.js') })
// monter(ctx) branche le client ; surImage(dt, ctx) le fait avancer à chaque image et dit au
// moteur, qui rend à la demande, quand d'autres lucioles bougent ; demonter() le retire.
import * as THREE from 'three';
import { brancherMulti } from './multi.js';
import { EMOTES } from './protocole.js';

/** 'salut', 2, 'signe-2' ou '2' → le nom du signe, sinon null. */
export function signeDe(s) {
  if (EMOTES.includes(s)) return s;
  const n = Number(String(s ?? '').replace(/^signe-/, ''));
  return Number.isInteger(n) && n >= 1 && n <= EMOTES.length ? EMOTES[n - 1] : null;
}

export function creerModuleMulti({ brancher = brancherMulti, doc = globalThis.document, fenetre = globalThis.window } = {}) {
  let multi = null;
  let rappel = null;
  let desabonner = null;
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
        oeuvres: () => ctx.oeuvres?.() ?? [],
        reveil: ctx.reveiller ? { maj: (id) => ctx.reveiller(id) } : undefined,
        torchesAutres: ctx.torchesAutres,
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
