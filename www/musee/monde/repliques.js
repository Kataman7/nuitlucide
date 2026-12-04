// Les phrases du conservateur dans la baie et la galerie : on s'assoit, une phrase vient, toujours sous-titrée.
// Les textes et les voix viennent de /api/voix (src/data/voix.json) ; les textes ci-dessous ne servent que
// tant que ces sons n'y sont pas encore (même id : la version de /api/voix l'emporte, avec son fichier audio).

export const REPLIQUES_REPLI = [
  { id: 'monde-baie-revelation', cle: 'baie', texte: 'Oui, c’est bien elle. Le musée tourne autour de la Terre depuis 2041. Les œuvres voulaient voir d’où elles venaient.' },
  { id: 'monde-baie-feux', cle: 'baie', texte: 'Tu vois les taches brunes, au nord ? Les grands feux des années 2030. Regarde leurs bords : le vert revient, un peu plus chaque printemps.' },
  { id: 'monde-baie-cotes', cle: 'baie', texte: 'Les côtes ont changé. On a reculé des villes entières plutôt que de bâtir des murs. Ça a pris vingt ans, et personne ne le regrette.' },
  { id: 'monde-baie-lumieres', cle: 'baie', texte: 'La nuit, les villes brillent moins qu’avant. Ce n’est pas une panne. On éclaire enfin ce qui sert.' },
  { id: 'monde-baie-sahel', cle: 'baie', texte: 'Cette bande verte sous le Sahara, c’est la Grande Muraille verte. En 2026, beaucoup la croyaient impossible.' },
  { id: 'monde-baie-soleil', cle: 'baie', texte: 'Ici, le soleil se lève seize fois par jour. Le gardien de nuit a dû renégocier ses horaires.' },
  { id: 'monde-baie-reparer', cle: 'baie', texte: 'Toutes les tempêtes ne sont pas passées. Mais on a appris à vivre avec, et à réparer derrière.' },
  { id: 'monde-aurore', cle: 'aurore', texte: 'Une aurore, près du pôle. Le Soleil nous envoie ses particules, et la Terre répond en couleurs.' },
  { id: 'monde-vaisseau', cle: 'vaisseau', texte: 'Le cargo de six heures douze. Il monte des graines et redescend nos déchets triés. Toujours à l’heure.' },
  { id: 'monde-galerie-etoiles', cle: 'galerie', texte: 'Tu as vu les étoiles, dans la verrière du hall ? Elles bougent. Ce n’est pas le ciel, c’est nous. Le musée tourne, tout doucement.' },
  { id: 'monde-galerie-fenetre', cle: 'galerie', texte: 'Au bout de la galerie, il y a une fenêtre. Va voir. Je n’en dis pas plus.' },
  { id: 'monde-galerie-banc', cle: 'galerie', texte: 'Le banc de musée, quelle invention. Personne n’a jamais pensé à l’exposer.' },
  { id: 'monde-borne-accueil', cle: 'souvenir-futur', texte: 'Ici, on expose les souvenirs que les visiteurs rapportent du futur. Choisis le tien, je l’écris pour toi.' },
  { id: 'monde-borne-merci', cle: 'souvenir-futur-merci', texte: 'Ton souvenir est au mur. Il y restera jusqu’au matin.' },
];

const TYPES = new Set(['assise', 'evenement-monde', 'borne']);

// fusionne les sons de /api/voix (déclencheurs du monde) avec le repli ; rend { cle: [répliques] }
export function indexerRepliques(voix, repli = REPLIQUES_REPLI) {
  const parId = new Map(repli.map((r) => [r.id, { ...r }]));
  for (const s of voix?.sons ?? []) {
    if (!TYPES.has(s?.declencheur?.type) || !s.id || !s.texte) continue;
    parId.set(s.id, { id: s.id, cle: s.declencheur.cle, texte: s.texte, url: s.url ?? null, duree: s.duree ?? null, volume: s.volume ?? 1 });
  }
  const index = {};
  for (const r of parId.values()) (index[r.cle] ??= []).push(r);
  return index;
}

// durée d'affichage d'un sous-titre : celle de la voix, sinon au rythme de la lecture (au moins 4 s), plus 1,2 s
export function dureeSousTitre(r) {
  const lecture = Math.max(4, (r?.texte?.length ?? 0) * 0.065);
  return (Number(r?.duree) > 0 ? Number(r.duree) : lecture) + 1.2;
}

// tour à tour, sans hasard : chaque assise donne la phrase suivante de sa liste
export function creerSuite(index) {
  const rang = {};
  return {
    suivante(cle) {
      const liste = index[cle];
      if (!liste?.length) return null;
      const i = rang[cle] ?? 0;
      rang[cle] = (i + 1) % liste.length;
      return liste[i];
    },
  };
}

export async function chargerRepliques(envoyer = globalThis.fetch) {
  try {
    const r = await envoyer('/api/voix');
    if (!r.ok) return indexerRepliques(null);
    return indexerRepliques(await r.json());
  } catch {
    return indexerRepliques(null);
  }
}

// le sous-titre dans le calque d'interface : « Le conservateur » puis la phrase ; annoncé aux lecteurs d'écran
export function creerSousTitre(calque, { doc = globalThis.document, minuterie = globalThis } = {}) {
  const el = doc.createElement('p');
  el.className = 'monde-sous-titre';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.hidden = true;
  calque?.appendChild(el);
  let minuteur = null;
  const cacher = () => {
    el.hidden = true;
    el.textContent = '';
    minuteur = null;
  };
  return {
    element: el,
    montrer(r) {
      if (!r) return 0;
      if (minuteur) minuterie.clearTimeout(minuteur);
      el.replaceChildren();
      const qui = doc.createElement('span');
      qui.className = 'monde-sous-titre-qui';
      qui.textContent = 'Le conservateur';
      el.append(qui, ` ${r.texte}`);
      el.hidden = false;
      const s = dureeSousTitre(r);
      minuteur = minuterie.setTimeout(cacher, s * 1000);
      return s;
    },
    cacher() {
      if (minuteur) minuterie.clearTimeout(minuteur);
      cacher();
    },
  };
}

// la voix : seulement si le son est activé par le visiteur (sons.actif). Par la file de voix unique du moteur
// (sons.dire : une seule voix à la fois dans tout le musée) si elle existe, sinon par son lecteur, sinon par
// un élément <audio> ; jamais deux voix du monde en même temps
export function creerVoix({ sons = null, fabriquer = (url) => new globalThis.Audio(url) } = {}) {
  let courante = null;
  const arreter = () => {
    courante?.pause?.();
    courante = null;
  };
  return {
    // rend « file » quand la file du moteur s'en charge (elle affiche alors son propre sous-titre, synchronisé) ;
    // surRefus est appelé si la voix n'y passe pas (réglage « aucune », file pleine)
    jouer(r, { surRefus = () => {} } = {}) {
      arreter();
      if (!r?.url || !sons?.actif) return false;
      if (typeof sons.dire === 'function') {
        const p = sons.dire({ id: r.id, url: r.url, texte: r.texte, duree: r.duree ?? null, volume: r.volume ?? 1, priorite: 'conservateur' });
        courante = p ?? null;
        if (!p) {
          surRefus();
          return false;
        }
        Promise.resolve(p).then((x) => x === null && surRefus(), () => surRefus());
        return 'file';
      }
      if (typeof sons.jouer === 'function') {
        courante = sons.jouer(r.url, { volume: r.volume ?? 1 }) ?? null;
        return true;
      }
      courante = fabriquer(r.url);
      courante.volume = Math.min(1, r.volume ?? 1);
      courante.play?.()?.catch?.(() => {});
      return true;
    },
    arreter,
  };
}
