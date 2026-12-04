// L'interface du casino, posée sur le calque du moteur une fois le visiteur assis : le nombre de
// jetons, une aide d'une ligne, le menu contextuel (Tirer, Rester, Doubler, Miser…), le résultat
// d'un tirage avec le commentaire du guide, et les sous-titres du croupier. Tout se joue au
// clavier (flèches, E ou Entrée), à la manette (A) et au doigt (les boutons).

export const URL_STYLE = '/musee/casino/casino.css';

// Typographie française : espace insécable avant « : ; ! ? » et à l'intérieur des guillemets « ».
// Tout texte affiché par le casino passe par ici, y compris ceux qui viennent des données ou du guide.
export const INSECABLE = '\u00a0';
export function typo(texte) {
  if (typeof texte !== 'string') return texte;
  return texte
    .replace(/[ \u00a0\u202f]*([:;!?»])/g, (m, signe, i) => (i === 0 ? signe : `${INSECABLE}${signe}`))
    .replace(/«[ \u00a0\u202f]*/g, `«${INSECABLE}`)
    // pas d'espace devant les deux-points d'une adresse ou d'une heure (https://, 16:39)
    .replace(new RegExp(`(\\w)${INSECABLE}:(?=//|\\d)`, 'g'), '$1:');
}

function el(doc, balise, classe, texte) {
  const e = doc.createElement(balise);
  if (classe) e.className = classe;
  if (texte !== undefined) e.textContent = typo(texte);
  return e;
}

export const pluriel = (n, mot) => `${n} ${mot}${Math.abs(n) > 1 ? 's' : ''}`;

export function chargerStyle(doc = globalThis.document, url = URL_STYLE) {
  if (!doc?.head || doc.querySelector(`link[href="${url}"]`)) return;
  const l = doc.createElement('link');
  l.rel = 'stylesheet';
  l.href = url;
  doc.head.append(l);
}

export function creerInterface(calque, doc = calque.ownerDocument) {
  const racine = el(doc, 'section', 'casino-panneau');
  racine.hidden = true;
  racine.setAttribute('aria-label', 'Casino des souvenirs');
  const tete = el(doc, 'header', 'casino-tete');
  const titre = el(doc, 'h2', 'casino-titre');
  const jetons = el(doc, 'p', 'casino-jetons');
  // se lever sans clavier (téléphone, tablette) : Échap ou B font la même chose
  const lever = el(doc, 'button', 'bouton-second casino-lever', 'Se lever');
  lever.type = 'button';
  let surLever = () => {};
  lever.addEventListener('click', () => surLever());
  tete.append(titre, jetons, lever);
  const message = el(doc, 'p', 'casino-message');
  message.setAttribute('role', 'status');
  const resultat = el(doc, 'div', 'casino-resultat');
  resultat.hidden = true;
  const menu = el(doc, 'div', 'casino-menu');
  menu.setAttribute('role', 'toolbar');
  menu.setAttribute('aria-label', 'Actions');
  const aide = el(doc, 'p', 'casino-aide');
  racine.append(tete, message, resultat, menu, aide);
  // les sous-titres restent visibles même panneau replié, en bas de l'écran
  const sousTitres = el(doc, 'p', 'casino-sous-titres');
  sousTitres.setAttribute('aria-live', 'polite');
  sousTitres.hidden = true;
  calque.append(racine, sousTitres);

  let boutons = [];
  let choix = -1;
  let surChoix = () => {};

  function focaliser(i) {
    if (!boutons.length) return;
    choix = (i + boutons.length) % boutons.length;
    boutons.forEach((b, k) => b.classList.toggle('choisi', k === choix));
    boutons[choix].focus?.({ preventScroll: true });
  }

  return {
    racine,
    ouvrir(nom, ligneAide, quandLever = () => {}) {
      surLever = quandLever;
      titre.textContent = typo(nom);
      aide.textContent = typo(ligneAide);
      racine.hidden = false;
    },
    fermer() {
      racine.hidden = true;
      resultat.hidden = true;
      message.textContent = '';
      sousTitres.hidden = true;
    },
    jetons(n) {
      jetons.textContent = pluriel(n, 'jeton');
    },
    message(texte) {
      message.textContent = typo(texte ?? '');
    },
    // actions : [{ id, libelle, actif = true }] ; le premier actif est choisi.
    menu(actions, quand) {
      surChoix = quand;
      const garde = boutons[choix]?.dataset.action;
      boutons = actions.map((a) => {
        const b = el(doc, 'button', 'bouton casino-action', a.libelle);
        b.type = 'button';
        b.dataset.action = a.id;
        b.disabled = a.actif === false;
        b.addEventListener('click', () => surChoix(a.id));
        return b;
      });
      menu.replaceChildren(...boutons);
      const i = boutons.findIndex((b) => b.dataset.action === garde && !b.disabled);
      if (boutons.length) focaliser(i >= 0 ? i : Math.max(0, boutons.findIndex((b) => !b.disabled)));
      else choix = -1;
    },
    // Flèches : passe au bouton actif suivant (ou précédent).
    deplacer(sens) {
      if (!boutons.length) return;
      for (let k = 1; k <= boutons.length; k += 1) {
        const i = (choix + sens * k + boutons.length * k) % boutons.length;
        if (!boutons[i].disabled) {
          focaliser(i);
          return;
        }
      }
    },
    valider() {
      const b = boutons[choix];
      if (b && !b.disabled) surChoix(b.dataset.action);
      return Boolean(b && !b.disabled);
    },
    get choix() {
      return boutons[choix]?.dataset.action ?? null;
    },
    // Le résultat d'un tirage : rareté, titre, porteur, gain, commentaire du guide, lien vers l'œuvre.
    resultat({ rarete, titre: t, qui, gain, lien, commentaire = 'Le gardien réfléchit…', source = '' } = {}) {
      const r = [el(doc, 'p', 'casino-rarete', rarete), el(doc, 'h3', 'casino-oeuvre', t), el(doc, 'p', 'casino-qui', qui), el(doc, 'p', 'casino-gain', gain)];
      const c = el(doc, 'p', 'casino-commentaire', commentaire);
      const s = el(doc, 'p', 'casino-source', source);
      r.push(c, s);
      if (lien) {
        const a = el(doc, 'a', 'lien casino-lien', 'Aller voir l’œuvre');
        a.href = lien;
        r.push(a);
      }
      resultat.replaceChildren(...r);
      resultat.hidden = false;
      resultat.dataset.rarete = rarete ?? '';
    },
    commentaire(texte, source) {
      const c = resultat.querySelector('.casino-commentaire');
      const s = resultat.querySelector('.casino-source');
      if (c) c.textContent = typo(texte);
      if (s) s.textContent = typo(source);
    },
    cacherResultat() {
      resultat.hidden = true;
    },
    sousTitre(texte) {
      sousTitres.hidden = !texte;
      sousTitres.textContent = typo(texte ?? '');
    },
    jeter() {
      racine.remove();
      sousTitres.remove();
    },
  };
}
