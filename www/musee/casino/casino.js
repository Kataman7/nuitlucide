// Le casino des souvenirs : un module du musée 3D, monté quand le visiteur approche de sa salle.
// On s'assoit d'un seul geste (E au clavier, A à la manette, un toucher) devant une machine à sous
// ou à la table de blackjack, et on joue sur place, avec les jetons gagnés en réveillant les
// œuvres. Échap ou B pour se lever. Contrat du moteur : jeu.brancher(module), ctx.interactions,
// ctx.assise, ctx.ui, ctx.jetons, ctx.sons.
import * as THREE from 'three';
import { alea } from '../../machine.js';
import { creerCaisse } from '../../jetons.js';
import { assiseMachine, boiteMonde, boitesSalle, croupierTable, disposition, placesTable, repereDeZone, versMonde } from './disposition.js';
import { creerCroupier } from './croupier3d.js';
import { chargerStyle, creerInterface, pluriel, URL_STYLE } from './interface.js';
import { creerJeuMachines, ECLAT } from './jeuMachines.js';
import { creerJeuPoker } from './jeuPoker.js';
import { creerJeuTable } from './jeuTable.js';
import { creerPokerSolo } from './pokerSolo.js';
import { bandes as bandesDe } from './rouleaux.js';
import { chargerObjets, entreesCasino, MANIFESTE_OBJETS } from './objets.js';
import { creerSalle, toileCartes, toileRouleaux, toileTapis } from './salle3d.js';
import { creerSons } from './sons.js';
import { creerTableReseau } from './tableReseau.js';
import { creerTableSolo } from './tableSolo.js';
import { chargerManifeste, creerVoix, ESSENTIELLES } from './voix.js';

export const NOM = 'casino';
// les répliques enregistrées du croupier (texte, mp3, enveloppe pour la mâchoire)
export const MANIFESTE_VOIX = 'https://medias.nuitlucide.fr/audio/croupier/croupier.b1bff7dad3.json';
export const RAYON_INVITE = 1.1;
export const AIDE = {
  machine: 'E, A ou Entrée : tirer le levier · Échap ou B : se lever',
  table: 'Flèches : choisir · E, A ou Entrée : valider · Échap ou B : se lever',
  poker: 'Flèches : choisir · E, A ou Entrée : valider · Échap ou B : se lever avec son tapis',
};
// Les touches lues par le casino quand le visiteur est assis (le moteur garde Échap pour se lever).
export const TOUCHES = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1, Enter: 0, ' ': 0, e: 0, E: 0 };
// les id d'action du casino (le reste, comme la lampe, n'est pas pour nous)
const ID_CASINO = /^(jouer(-\d+)?|miser-plus|miser-moins|tirer|rester|doubler|suivre|relancer|coucher|lever)$/;
const REPERE_DEFAUT = { cx: 0, cz: 0, angle: 0, largeur: 20, profondeur: 14 };
// Les boutons du téléphone selon l'endroit (contrat de la manette contextuelle : 8 actions au plus,
// id en minuscules, libellé de 24 caractères au plus). `etat` résume la partie en cours.
export function actionsManette(etat) {
  const a = (id, libelle) => ({ id, libelle: libelle.slice(0, 24) });
  const lever = a('lever', 'Se lever');
  const regler = [a('miser-moins', 'Miser −'), a('miser-plus', 'Miser +')];
  const c = actionsBrutes(etat, a, lever, regler);
  return c.titre ? { ...c, titre: c.titre.slice(0, 40) } : c;
}

function actionsBrutes(etat, a, lever, regler) {
  if (etat.type === 'machine') {
    return { mode: 'casino-machine', titre: `Machine à souvenirs · ${pluriel(etat.mise, 'jeton')}`, actions: etat.occupe ? [lever] : [...regler, a(`jouer-${etat.mise}`, `Lancer, ${pluriel(etat.mise, 'jeton')}`), lever] };
  }
  if (etat.type === 'table') {
    const g = etat.gestes;
    const titre = `Blackjack · mise ${pluriel(etat.mise, 'jeton')}`;
    if (g.includes('miser')) return { mode: 'casino-blackjack', titre, actions: [...regler, a(`jouer-${etat.mise}`, `Jouer ${pluriel(etat.mise, 'jeton')}`), lever] };
    if (g.includes('tirer')) return { mode: 'casino-blackjack', titre, actions: [...g.filter((x) => x !== 'nouvelleManche').map((x) => a(x, { tirer: 'Tirer', rester: 'Rester', doubler: 'Doubler' }[x])), lever] };
    if (g.includes('nouvelleManche')) return { mode: 'casino-blackjack', titre, actions: [a(`jouer-${etat.mise}`, `Rejouer, ${pluriel(etat.mise, 'jeton')}`), ...regler, lever] };
    return { mode: 'casino-blackjack', titre, actions: [lever] };
  }
  if (etat.type === 'poker') {
    const g = etat.gestes;
    if (g.includes('donner')) return { mode: 'casino-poker', titre: 'Poker des automates', actions: [a('jouer', etat.tapis > 0 ? 'Main suivante' : 'Reprendre des jetons'), lever] };
    if (!g.length) return { mode: 'casino-poker', titre: 'Poker des automates', actions: [lever] };
    const suivre = g.includes('parole') ? a('suivre', 'Parole') : a('suivre', 'Suivre');
    return { mode: 'casino-poker', titre: 'Poker des automates', actions: [suivre, ...(g.includes('relancer') ? [a('relancer', 'Relancer')] : []), a('coucher', 'Se coucher'), lever] };
  }
  return { mode: 'libre' };
}

// « jouer », ou « jouer-3 » (la mise dans l'id)
export const estJouer = (id) => id === 'jouer' || String(id).startsWith('jouer-');
// Les actions de l'assise du moteur : les mêmes, sans « Se lever » (le moteur l'ajoute), 7 au plus.
export const actionsAssise = (c) => (c.actions ?? []).filter((x) => x.id !== 'lever').slice(0, 7);

// une respiration : rend la main au navigateur le temps d'une image
export const souffle = () => new Promise((ok) => setTimeout(ok, 0));

// Cap et inclinaison du regard (convention du moteur : cap 0 = vers −z), d'un point vers un autre,
// les deux dans le repère de la salle.
export function orientation(de, vers, repere = REPERE_DEFAUT) {
  const a = versMonde(de, repere);
  const b = versMonde(vers, repere);
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2((vers.y ?? 0) - (de.y ?? 0), Math.hypot(dx, dz)) };
}

const demanderGuideDefaut = (question) =>
  fetch('/api/assistant', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question }) }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
const chargerMuseeDefaut = () => fetch('/api/musee').then((r) => (r.ok ? r.json() : { oeuvres: [], salles: [] }));
// le carnet de visite du musée (www/succes.js) : un succès débloqué rapporte des jetons, une seule fois
export const URL_SUCCES = '/succes.js';
// charge un module du site par son adresse (chargé par le navigateur, pas par un outil de build)
export const importerSucces = (url) => import(/* @vite-ignore */ url);
// débloque un succès par le carnet chargé à la demande ; sans carnet, ne fait rien et rend false
export const debloquerPar = (importer) => (id) =>
  Promise.resolve()
    .then(() => importer(URL_SUCCES))
    .then((m) => m?.succes?.debloquer?.(id) ?? false)
    .catch(() => false);

// les chargeurs GLB du moteur (meshopt, KTX2), créés à la demande (adresse en variable : chargée par le navigateur)
export const URL_ASSETS = '/musee/moteur/assets.js';
const chargeurMoteur = async (renderer) => {
  const { creerChargeurs } = await import(/* @vite-ignore */ URL_ASSETS);
  const ch = await creerChargeurs(renderer);
  return (url) => ch.gltf.loadAsync(url);
};

export function creerModuleCasino({
  chargerMusee = chargerMuseeDefaut,
  demanderGuide = demanderGuideDefaut,
  manifesteVoix = MANIFESTE_VOIX,
  hasard = alea,
  reseau = true,
  WS = globalThis.WebSocket,
  style = URL_STYLE,
  // les objets de l'atelier 3D : un chargeur (renderer) => (url) => gltf, ou null pour garder les formes de repli
  chargeurObjets = chargeurMoteur,
  debloquer = debloquerPar(importerSucces),
  manifesteObjets = MANIFESTE_OBJETS,
} = {}) {
  let c = null;

  async function monter(ctx) {
    const doc = ctx.ui?.ownerDocument ?? globalThis.document;
    const fenetre = doc?.defaultView ?? globalThis.window;
    if (style) chargerStyle(doc, style);
    const reduit = Boolean(fenetre?.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const m = await Promise.resolve(chargerMusee()).catch(() => ({}));
    const musee = { oeuvres: m?.oeuvres ?? [], salles: m?.salles ?? [] };
    const zone = ctx.plan?.zone ?? ctx.plan;
    const repere = Number.isFinite(zone?.x0) ? repereDeZone(zone) : REPERE_DEFAUT;
    const disp = disposition({ largeur: repere.largeur, profondeur: repere.profondeur });
    const bandes = bandesDe(musee.salles);
    // le montage respire entre ses étapes (une tâche chacune) : aucune image du musée ne dépasse 100 ms
    const creerCanvas = ctx.creerCanvas ?? ((l, h) => Object.assign(doc.createElement('canvas'), { width: l, height: h }));
    const toiles = {};
    await souffle();
    toiles.rouleaux = toileRouleaux(creerCanvas, bandes, musee.salles);
    await souffle();
    toiles.tapis = toileTapis(creerCanvas);
    await souffle();
    toiles.cartes = toileCartes(creerCanvas);
    await souffle();
    const salle = creerSalle({ disposition: disp, salles: musee.salles, bandes, doc, creerCanvas, toiles });
    await souffle();
    const poseCroupier = croupierTable(disp.tables[0]);
    const croupier = creerCroupier(poseCroupier);
    const groupe = new THREE.Group();
    groupe.name = 'casino-salle';
    groupe.position.set(repere.cx, 0, repere.cz);
    groupe.rotation.y = repere.angle;
    groupe.add(salle.racine, croupier.racine);
    // textures envoyées et programmes compilés hors du rendu, par la file du moteur, AVANT que la salle
    // n'entre dans la scène : sinon la première image qui la montre compile tout d'un coup (vu : 333 ms)
    for (const tex of salle.textures) ctx.envoyer?.(tex);
    await Promise.resolve(ctx.compiler?.(groupe)).catch(() => {});
    // dans le groupe de la zone casino : les portails du moteur le cachent quand la salle n'est pas en vue
    // (ce groupe est à l'origine du musée, la salle garde ses coordonnées)
    (ctx.zones?.racine?.(NOM) ?? ctx.scene).add(groupe);
    // ce que le visiteur ne traverse pas : machines, tables, croupier, automates
    const boites = boitesSalle(disp).map((b) => ctx.collisions?.ajouter(boiteMonde(b, repere)) ?? null);

    const caisse = ctx.jetons ?? creerCaisse();
    const ui = creerInterface(ctx.ui ?? doc.body, doc);
    // les sons et les voix passent par le lecteur partagé du musée (coupé avec le reste du musée)
    const sons = creerSons(ctx.sons ?? null);
    const manifeste = await chargerManifeste(manifesteVoix);
    const voix = creerVoix({ manifeste, lecteur: ctx.sons ?? null, sousTitre: (t) => ui.sousTitre(t), essentielles: ESSENTIELLES });
    const machines = creerJeuMachines({ salle, nombre: disp.machines.length, bandes, caisse, musee, hasard, reduit, sons, voix, ui, demanderGuide, debloquer });
    const places = placesTable(disp.tables[0]);
    const monde = (p) => versMonde(p, repere);
    let assis = null;
    // vrai pendant qu'on déplace le visiteur d'une place à l'autre de la table (le serveur a choisi)
    let changeDePlace = false;
    const table = creerJeuTable({
      salle,
      places,
      croupier,
      poseCroupier,
      caisse,
      voix,
      sons,
      ui,
      musee,
      hasard,
      demanderGuide,
      debloquer,
      creerSolo: (place) => creerTableSolo({ place }),
      creerReseau: reseau && WS ? () => creerTableReseau({ table: 1, WS }) : null,
      // le serveur donne une autre place que celle choisie : le visiteur y est déplacé
      // Le moteur relève d'abord le visiteur (et appelle surQuitter) : ce changement-là ne doit rien fermer.
      quandPlace: (place) => {
        if (assis?.type !== 'table' || assis.i === place || !places[place]) return;
        changeDePlace = true;
        try {
          prendre(places[place], { type: 'table', i: place });
        } finally {
          changeDePlace = false;
        }
      },
    });

    const poker = creerJeuPoker({ salle, table: disp.poker, places: salle.placesPoker, caisse, voix, sons, ui, creerPartie: (n) => creerPokerSolo({ tapis: n }) });

    // l'heure où le visiteur s'est assis : la touche (ou le bouton A) qui l'a fait asseoir arrive aussi
    // aux écouteurs du casino, juste après ceux du moteur ; elle ne doit pas tirer le levier.
    let assisA = -Infinity;
    const horloge = () => fenetre?.performance?.now?.() ?? Date.now();
    const gesteDAssise = (e) => e.repeat || (Number.isFinite(e.timeStamp) && e.timeStamp <= assisA);

    function prendre(pose, quoi) {
      assis = quoi;
      assisA = horloge();
      ctx.assise?.prendre({
        position: monde(pose.yeux),
        // le point regardé, et le même regard en cap et inclinaison (deux formes possibles du contrat)
        regard: { ...monde(pose.regard), ...orientation(pose.yeux, pose.regard, repere) },
        surQuitter: lever,
        // les boutons du téléphone (et le A de la manette) tant qu'on est assis ; false : le bouton suit son chemin
        actions: actionsAssise(actionsManette(etatManette())),
        surAction: (id) => {
          if (id === 'a') return ui.valider();
          if (!ID_CASINO.test(id)) return false;
          surActionManette(id);
          return true;
        },
      });
      derniereManette = '';
    }

    function asseoirMachine(i) {
      if (assis) return;
      prendre(assiseMachine(disp.machines[i]), { type: 'machine', i });
      ui.ouvrir(`Machine à souvenirs n° ${i + 1}`, AIDE.machine, seLever);
      machines.asseoir(i);
      machines.eclairer(i, true);
    }

    function asseoirTable(i) {
      if (assis) return;
      prendre(places[i], { type: 'table', i });
      ui.ouvrir('Table de blackjack', AIDE.table, seLever);
      table.asseoir(i);
    }

    function asseoirPoker() {
      if (assis) return;
      prendre(salle.placesPoker[0], { type: 'poker', i: 0 });
      ui.ouvrir('Poker des automates', AIDE.poker, seLever);
      poker.asseoir();
    }

    function lever() {
      if (!assis || changeDePlace) return;
      derniereManette = '';
      if (assis.type === 'machine') {
        machines.eclairer(assis.i, false);
        machines.lever();
      } else if (assis.type === 'poker') poker.lever();
      else table.lever();
      assis = null;
      ui.fermer();
    }

    // Les gestes du visiteur assis : choisir dans le menu, valider.
    function agir(action) {
      if (!assis) return false;
      if (action === 'gauche' || action === 'haut') ui.deplacer(-1);
      else if (action === 'droite' || action === 'bas') ui.deplacer(1);
      else if (action === 'interagir' || action === 'valider') return ui.valider();
      return true;
    }

    // Repli clavier tant que le moteur ne route pas les entrées vers le module assis.
    const surTouche = (e) => {
      if (!assis || ctx.assise?.routeEntrees || !(e.key in TOUCHES) || gesteDAssise(e)) return;
      // Entrée et Espace sur un bouton ou un lien le cliquent déjà : on les lui laisse ; E et les flèches restent au casino
      if ((e.key === 'Enter' || e.key === ' ') && e.target?.closest?.('button, a, input, textarea')) return;
      e.preventDefault();
      const sens = TOUCHES[e.key];
      if (sens) ui.deplacer(sens);
      else ui.valider();
    };
    fenetre?.addEventListener('keydown', surTouche);
    // la manette du téléphone : bouton A = valider, stick gauche = choisir, Menu = se lever
    let stick = 0;
    const surManette = (e) => {
      const d = e.detail;
      if (!assis || !d || gesteDAssise(e)) return;
      if (d.type === 'bouton' && d.appui && d.id === 'a') {
        if (typeof ctx.assise?.action !== 'function') ui.valider();
      }
      else if (d.type === 'bouton' && d.appui && (d.id === 'menu' || d.id === 'b')) liberer();
      else if (d.type === 'joystick') {
        const sens = Math.abs(d.x) > 0.6 ? Math.sign(d.x) : Math.abs(d.y) > 0.6 ? Math.sign(d.y) : 0;
        if (sens && sens !== stick) ui.deplacer(sens);
        stick = sens;
      }
    };
    fenetre?.addEventListener('manette', surManette);
    // « Aller voir l'œuvre » : on se lève avant que le moteur n'emmène le visiteur devant elle
    const liberer = () => (ctx.assise?.liberer ?? ctx.assise?.rendre)?.call(ctx.assise);
    // le bouton « Se lever » : le moteur rend la main (et appelle surQuitter) ; lever() ne joue qu'une fois
    const seLever = () => {
      liberer();
      lever();
    };
    const surAncre = () => {
      if (assis) liberer();
      lever();
    };
    fenetre?.addEventListener('hashchange', surAncre);
    // La manette du téléphone suit le menu : à chaque menu affiché, ses boutons de jeu (sans doublon).
    let derniereManette = '';
    const etatManette = () => {
      if (assis?.type === 'machine') return { type: 'machine', mise: machines.mise, occupe: machines.etat(assis.i)?.phase !== 'repos' };
      if (assis?.type === 'table') return { type: 'table', mise: table.miseChoisie, gestes: table.source?.actions() ?? [] };
      if (assis?.type === 'poker') return { type: 'poker', gestes: poker.partie?.actions() ?? [], tapis: poker.partie?.tapis ?? 0 };
      return { type: 'libre' };
    };
    const surActionManette = (id, appui = true) => {
      if (!assis || appui === false) return;
      if (id === 'lever') seLever();
      else if (assis.type === 'machine') {
        if (estJouer(id)) machines.lancer();
        else if (id === 'miser-plus' || id === 'miser-moins') machines.miser(id === 'miser-plus' ? 1 : -1);
      } else if (assis.type === 'table') {
        if (estJouer(id)) table.jouer();
        else if (id === 'miser-plus' || id === 'miser-moins') table.miser(id === 'miser-plus' ? 1 : -1);
        else table.choisir(id);
      } else if (estJouer(id)) poker.choisir(poker.partie?.tapis > 0 ? 'donner' : 'recaver');
      else if (id === 'suivre') poker.choisir((poker.partie?.actions() ?? []).includes('parole') ? 'parole' : 'suivre');
      else poker.choisir(id);
    };
    const envoyerManette = () => {
      if (!assis) return;
      const c = actionsManette(etatManette());
      const cle = JSON.stringify(c);
      if (cle === derniereManette) return;
      derniereManette = cle;
      ctx.manette?.contexte?.({ ...c, surAction: surActionManette });
      // l'assise du moteur : par sa méthode si elle existe, sinon dans sa liste (il en surveille les id)
      const nouvelles = actionsAssise(c);
      if (typeof ctx.assise?.changerActions === 'function') ctx.assise.changerActions(nouvelles);
      else if (Array.isArray(ctx.assise?.actions)) ctx.assise.actions.splice(0, ctx.assise.actions.length, ...nouvelles);
    };
    const menuDom = ui.menu;
    ui.menu = (actions, quand) => {
      menuDom(actions, quand);
      envoyerManette();
    };

    const quitterCaisse = caisse.ecouter?.((n) => ui.jetons(n));
    // un succès du carnet débloqué pendant qu'on joue : annoncé au panneau
    const surSucces = (e) => {
      const d = e.detail;
      if (!assis || !d?.titre) return;
      ui.message(`Succès « ${d.titre} » : +${pluriel(d.jetons ?? 0, 'jeton')}.`);
      ui.jetons(caisse.jetons);
    };
    doc?.addEventListener('succes-debloque', surSucces);

    const retraits = [];
    const ajouter = (o) => {
      const r = ctx.interactions?.ajouter(o);
      if (typeof r === 'function') retraits.push(r);
      else retraits.push(() => ctx.interactions?.retirer?.(r ?? o.id));
    };
    disp.machines.forEach((mc, i) => {
      salle.eclairer(i, ECLAT.repos);
      ajouter({ id: `casino-machine-${i + 1}`, position: monde(assiseMachine(mc).invite), rayon: RAYON_INVITE, libelle: 's’asseoir à la machine à souvenirs', action: () => asseoirMachine(i) });
    });
    places.forEach((p, i) => {
      ajouter({ id: `casino-table-place-${i + 1}`, position: monde(p.invite), rayon: RAYON_INVITE, libelle: 's’asseoir à la table de blackjack', action: () => asseoirTable(i) });
    });
    ajouter({ id: 'casino-poker', position: monde(salle.placesPoker[0].invite), rayon: RAYON_INVITE, libelle: 's’asseoir à la table de poker des automates', action: asseoirPoker });

    let t = 0;
    c = {
      ctx,
      groupe,
      salle,
      croupier,
      machines,
      table,
      ui,
      voix,
      caisse,
      repere,
      disp,
      asseoirMachine,
      asseoirTable,
      asseoirPoker,
      poker,
      lever,
      agir,
      get assis() {
        return assis;
      },
      maj(dt) {
        t += dt;
        let bouge = machines.maj(dt);
        bouge = table.maj(dt, t) || bouge;
        bouge = poker.maj(dt, t) || bouge;
        bouge = croupier.maj(dt, t, voix.amplitude(t), reduit) || bouge;
        if (bouge) ctx.signalerMouvement?.();
        return bouge;
      },
      jeter() {
        fenetre?.removeEventListener('keydown', surTouche);
        fenetre?.removeEventListener('manette', surManette);
        doc?.removeEventListener('succes-debloque', surSucces);
        for (const b of boites) if (b) ctx.collisions?.retirer?.(b);
        fenetre?.removeEventListener('hashchange', surAncre);
        quitterCaisse?.();
        for (const r of retraits) r();
        if (assis) liberer();
        voix.taire();
        groupe.parent?.remove(groupe);
        salle.jeter();
        croupier.jeter();
        ui.jeter();
      },
    };
    c.objets = remplacerParObjets(ctx, c).catch(() => false);
    return c;
  }

  // Les objets de l'atelier arrivent après coup : chargés, envoyés au GPU, compilés, puis échangés d'un coup
  // avec les formes de repli. En cas d'échec, rien ne change.
  async function remplacerParObjets(ctx, etat) {
    if (!chargeurObjets || !ctx.renderer) return false;
    const entrees = (await entreesCasino(Promise.resolve(ctx.manifeste))) ?? (await entreesCasino(manifesteObjets));
    if (!entrees) return false;
    const charger = await chargeurObjets(ctx.renderer);
    const objets = await chargerObjets(entrees, charger);
    if (c !== etat) return false;
    const decor = etat.salle.adopterObjets(objets);
    const croupier = objets.croupier ? etat.croupier.adopter(objets.croupier) : null;
    if (!decor) return false;
    const attente = new THREE.Group();
    attente.add(decor.groupe);
    if (croupier) attente.add(croupier.objet);
    attente.traverse((o) => {
      if (o.material?.map) ctx.envoyer?.(o.material.map);
    });
    await Promise.resolve(ctx.compiler?.(attente)).catch(() => {});
    if (c !== etat) return false;
    decor.activer();
    croupier?.activer();
    ctx.signalerMouvement?.();
    return true;
  }

  return {
    nom: NOM,
    zone: NOM,
    monter,
    surImage(dt) {
      return c ? c.maj(dt) : false;
    },
    demonter() {
      c?.jeter();
      c = null;
    },
    get etat() {
      return c;
    },
  };
}

export default creerModuleCasino();
