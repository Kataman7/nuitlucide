// L'exposition éphémère « Ton souvenir du futur » : à la borne de la baie, le visiteur choisit un
// domaine, des porteurs, une réussite et une année dans des listes fermées
// (src/data/souvenir-futur.json). Aucun texte libre n'entre : seuls des identifiants connus passent.

// Les identifiants envoyés → les choix du musée, ou null si l'un d'eux est inconnu. La réussite doit
// appartenir au domaine choisi.
export function composer(donnees, choix) {
  const etapes = new Map(donnees.etapes.map((e) => [e.id, e]));
  const trouver = (liste, id) => (typeof id === 'string' ? liste?.find((c) => c.id === id) : undefined);
  const domaine = trouver(etapes.get('domaine').choix, choix?.domaine);
  if (!domaine) return null;
  const porteurs = trouver(etapes.get('porteurs').choix, choix.porteurs);
  const reussite = trouver(etapes.get('reussite').parDomaine[domaine.id], choix.reussite);
  const annee = trouver(etapes.get('annee').choix, choix.annee);
  if (!porteurs || !reussite || !annee) return null;
  return { domaine, porteurs, reussite, annee: Number(annee.id) };
}

// L'objet exposé dans la vitrine du cartel composé sans le guide, un par domaine.
const VITRINE = {
  ocean: { titre: 'La mer retrouvée', objet: 'un galet poli par la marée porte la date du premier jour' },
  foret: { titre: 'La forêt revenue', objet: 'une graine séchée attend qu’on la replante' },
  sante: { titre: 'La santé partagée', objet: 'un carnet de consultations garde les prénoms des premiers soignés' },
  eau: { titre: 'L’eau retrouvée', objet: 'un bocal d’eau claire porte encore l’étiquette du premier relevé' },
  energie: { titre: 'La lumière gardée', objet: 'une petite ampoule reste allumée toute la nuit, sans facture' },
  savoir: { titre: 'Le savoir transmis', objet: 'un crayon taillé jusqu’au bout raconte les soirées d’apprentissage' },
};

const minuscule = (t) => t.charAt(0).toLowerCase() + t.slice(1);

// « Une classe… a fait », « Des pêcheuses… ont fait » : la réussite s'accorde avec ses porteurs.
export function accorder(porteurs, reussite) {
  const un = /^(Une?) /.exec(porteurs)?.[1];
  if (!un) return `${porteurs} ${reussite}`;
  const pronom = un === 'Une' ? 'elle' : 'il';
  return `${porteurs} ${reussite.replace(/^ont /, 'a ').replace('qu’ils ne consomment', `qu’${pronom} ne consomme`)}`;
}

export function cartelDeSecours({ domaine, porteurs, reussite, annee }) {
  const { titre, objet } = VITRINE[domaine.id] ?? { titre: 'Un souvenir du futur', objet: 'une page blanche attend la suite' };
  return {
    titre,
    texte: `En ${annee}, ${minuscule(accorder(porteurs.libelle, reussite.libelle))}. Au début, personne n’y croyait vraiment, pas même le gardien de nuit. Il a fallu des saisons de patience, quelques ratés et beaucoup de coups de main. Dans la vitrine, ${objet}.`,
  };
}
