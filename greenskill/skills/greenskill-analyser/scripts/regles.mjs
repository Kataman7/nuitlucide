// Catalogue des motifs gourmands. Chaque règle dit quelle ressource elle
// gaspille, dans quel contexte le motif devient coûteux (boucle, image par
// image, route serveur) et quel correctif type appliquer. Le détail, les
// exemples avant/après et la façon de mesurer le gain sont dans ../regles.md.

const JS = ['js'];
const ACCOLADES = ['js', 'cs', 'java'];
const TOUS = ['js', 'cs', 'java', 'py'];

/** Règles évaluées ligne par ligne sur le texte masqué (sans chaînes ni commentaires). */
export const REGLES_LIGNE = [
  {
    id: 'alloc-rendu',
    titre: 'Allocation d’objets à chaque image',
    ressource: 'mémoire',
    gravite: 'haute',
    langages: JS,
    contexte: 'rendu',
    motif: /\bnew\s+(?:THREE\.)?(?:Vector[234]|Matrix[34]|Quaternion|Euler|Color|Box3|Sphere|Ray|Raycaster|Plane|Frustum|Float32Array|Uint8Array)\b|\.clone\(\)/,
    correctif: 'Créer l’objet une fois hors de la boucle de rendu et le réutiliser (.set(), .copy()) : plus de ramasse-miettes en pleine animation.',
  },
  {
    id: 'ressource-gpu-rendu',
    titre: 'Géométrie, matériau ou texture créés à chaque image',
    ressource: 'GPU',
    gravite: 'haute',
    langages: JS,
    contexte: 'rendu',
    motif: /\bnew\s+(?:THREE\.)?\w*(?:Geometry|Material|Texture)\s*\(/,
    correctif: 'Créer la ressource une seule fois, puis modifier ses uniformes ou ses attributs ; appeler .dispose() sur ce qui est remplacé.',
  },
  {
    id: 'taille-rendu',
    titre: 'Résolution ou taille du rendu redéfinie à chaque image',
    ressource: 'GPU',
    gravite: 'haute',
    langages: JS,
    contexte: 'rendu',
    motif: /\.(?:setPixelRatio|setSize)\s*\(/,
    correctif: 'Appeler setPixelRatio et setSize une fois, puis seulement sur l’événement resize et si la valeur change : chaque appel réalloue le tampon d’image.',
  },
  {
    id: 'pixel-ratio-non-plafonne',
    titre: 'Densité de pixels non plafonnée',
    ressource: 'GPU',
    gravite: 'haute',
    langages: JS,
    contexte: null,
    motif: /setPixelRatio\s*\(\s*(?:window\.)?devicePixelRatio\s*\)/,
    correctif: 'Plafonner : setPixelRatio(Math.min(devicePixelRatio, 1.5)). Un écran de densité 3 calcule 9 fois plus de pixels qu’en densité 1, pour une différence à peine visible.',
  },
  {
    id: 'relecture-gpu',
    titre: 'Relecture synchrone du GPU dans une boucle',
    ressource: 'GPU',
    gravite: 'haute',
    langages: JS,
    contexte: 'boucle',
    motif: /\b(?:readPixels|getImageData|readRenderTargetPixels)\s*\(/,
    correctif: 'Éviter de relire le GPU à chaque passage : le processeur attend que la carte graphique ait fini. Relire rarement, en asynchrone, ou calculer côté CPU.',
  },
  {
    id: 'lumiere-boucle',
    titre: 'Lumière dynamique créée dans une boucle',
    ressource: 'GPU',
    gravite: 'haute',
    langages: JS,
    contexte: 'boucle',
    motif: /\bnew\s+(?:THREE\.)?(?:PointLight|SpotLight)\s*\(/,
    correctif: 'Chaque lumière ponctuelle s’ajoute au calcul de chaque pixel éclairé : cuire l’éclairage dans une texture, ou garder 1 à 3 lumières.',
  },
  {
    id: 'etat-shader-rendu',
    titre: 'État de compilation des shaders lu à chaque image',
    ressource: 'GPU',
    gravite: 'haute',
    langages: JS,
    contexte: 'rendu',
    motif: /\.(?:isReady|getProgramParameter|getShaderParameter|getProgramInfoLog)\s*\(/,
    correctif: 'Ne jamais interroger la compilation dans la boucle : le pilote termine alors la compilation sur-le-champ (0,3 à 1,8 s mesurées sous ANGLE). Compiler à l’avance (renderer.compileAsync) et attendre la promesse hors de la boucle.',
  },
  {
    id: 'mise-en-page-rendu',
    titre: 'Mise en page forcée à chaque image',
    ressource: 'CPU',
    gravite: 'moyenne',
    langages: JS,
    contexte: 'rendu',
    motif: /\.(?:getBoundingClientRect|getComputedStyle)\s*\(|\.(?:offset|client|scroll)(?:Width|Height|Top|Left)\b/,
    correctif: 'Lire les dimensions une fois (et sur resize) au lieu de forcer le navigateur à recalculer la mise en page à chaque image.',
  },
  {
    id: 'variable-css-animee',
    titre: 'Propriété CSS personnalisée réécrite à chaque image',
    ressource: 'CPU',
    gravite: 'moyenne',
    langages: JS,
    contexte: 'rendu',
    brut: true,
    motif: /\.style\.setProperty\(\s*["'`]--/,
    correctif: 'Une propriété --x non déclarée s’hérite : la changer sur un conteneur fait recalculer le style de tous ses descendants à chaque image. La déclarer avec @property { inherits: false } (et un héritage explicite pour les seuls éléments qui la lisent), ou l’écrire sur le seul élément qui l’utilise.',
  },
  {
    id: 'dom-boucle',
    titre: 'Recherche dans le DOM répétée dans une boucle',
    ressource: 'CPU',
    gravite: 'moyenne',
    langages: JS,
    contexte: 'boucle',
    motif: /\bdocument\.(?:querySelector(?:All)?|getElementById|getElementsBy\w+)\s*\(/,
    correctif: 'Chercher l’élément une fois avant la boucle et garder la référence.',
  },
  {
    id: 'innerhtml-boucle',
    titre: 'innerHTML enrichi dans une boucle',
    ressource: 'CPU',
    gravite: 'haute',
    langages: JS,
    contexte: 'boucle',
    motif: /\.innerHTML\s*\+=/,
    correctif: 'Chaque += relit et reconstruit tout le contenu : assembler les morceaux dans un tableau puis un seul innerHTML (ou un DocumentFragment).',
  },
  {
    id: 'concat-boucle',
    titre: 'Concaténation de chaînes dans une boucle',
    ressource: 'mémoire',
    gravite: 'moyenne',
    langages: TOUS,
    contexte: 'boucle',
    motif: /[\w$\]]\s*\+=\s*(?:[$@]?["'`]|f["'])|\b(?:String\.Concat|string\.Concat)\s*\(/,
    sauf: /\.innerHTML\s*\+=/,
    correctif: 'Accumuler dans un tableau puis join() (JS, Python), ou un StringBuilder (C#, Java) : chaque += recopie toute la chaîne.',
  },
  {
    id: 'requete-boucle',
    titre: 'Appel réseau dans une boucle',
    ressource: 'réseau',
    gravite: 'haute',
    langages: TOUS,
    contexte: 'boucle',
    motif: /\b(?:fetch|axios(?:\.\w+)?|got|ky)\s*\(|\$\.(?:ajax|get|post|getJSON)\s*\(|\bnew\s+XMLHttpRequest\b|\.(?:GetAsync|PostAsync|SendAsync|GetStringAsync|GetFromJsonAsync)\s*\(|\brequests\.(?:get|post|put|delete|patch)\s*\(|\burlopen\s*\(/,
    correctif: 'Regrouper en une seule requête (paramètre de lot), ou lancer en parallèle borné (Promise.all par paquets) ; mettre en cache ce qui ne change pas.',
  },
  {
    id: 'requete-base-boucle',
    titre: 'Requête à la base dans une boucle (N+1)',
    ressource: 'E/S base',
    gravite: 'haute',
    langages: TOUS,
    contexte: 'boucle',
    motif: /\.(?:findOne|findById|findByPk|findUnique|findFirst|query|raw|ExecuteScalar|ExecuteReader|executeQuery)\s*\(/,
    correctif: 'Une seule requête pour tout le lot (IN, jointure, include) au lieu d’une par élément.',
  },
  {
    id: 'await-boucle',
    titre: 'Attentes successives dans une boucle',
    ressource: 'réseau',
    gravite: 'moyenne',
    langages: JS,
    contexte: 'boucle-sequentielle',
    motif: /\bawait\b/,
    correctif: 'Si les opérations sont indépendantes, les lancer ensemble par paquets (Promise.all) : la durée totale devient celle du plus lent.',
  },
  {
    id: 'fichier-synchrone',
    titre: 'Lecture ou écriture de fichier synchrone dans une route ou une boucle',
    ressource: 'E/S disque',
    gravite: 'haute',
    langages: JS,
    contexte: 'route-ou-boucle',
    motif: /\b(?:readFileSync|writeFileSync|appendFileSync|readdirSync|statSync)\s*\(/,
    correctif: 'Lire une fois au démarrage et garder en mémoire, ou passer en asynchrone : un accès synchrone bloque toutes les autres requêtes.',
  },
  {
    id: 'fichier-boucle',
    titre: 'Fichier ouvert dans une boucle',
    ressource: 'E/S disque',
    gravite: 'moyenne',
    langages: ['py', 'cs', 'java'],
    contexte: 'boucle',
    motif: /\bopen\s*\(|\bFile\.(?:ReadAllText|ReadAllLines|ReadAllBytes|WriteAllText|AppendAllText)\s*\(|\bnew\s+File(?:Reader|InputStream|Writer)\s*\(/,
    correctif: 'Ouvrir le fichier une fois hors de la boucle, ou lire son contenu une fois et le réutiliser.',
  },
  {
    id: 'json-clone',
    titre: 'Copie profonde par JSON',
    ressource: 'CPU',
    gravite: 'moyenne',
    langages: JS,
    contexte: null,
    motif: /JSON\.parse\s*\(\s*JSON\.stringify\s*\(/,
    correctif: 'structuredClone(objet) : une seule passe, sans texte intermédiaire.',
  },
  {
    id: 'json-boucle',
    titre: 'Sérialisation JSON répétée dans une boucle',
    ressource: 'CPU',
    gravite: 'basse',
    langages: JS,
    contexte: 'boucle',
    motif: /\bJSON\.(?:parse|stringify)\s*\(/,
    correctif: 'Sérialiser une fois le résultat final, ou garder l’objet au lieu de son texte.',
  },
  {
    id: 'regex-boucle',
    titre: 'Expression régulière recompilée dans une boucle',
    ressource: 'CPU',
    gravite: 'moyenne',
    langages: TOUS,
    contexte: 'boucle',
    motif: /\bnew\s+(?:RegExp|Regex)\s*\(|\bPattern\.compile\s*\(|\bre\.compile\s*\(/,
    correctif: 'Compiler l’expression une fois, en constante hors de la boucle.',
  },
  {
    id: 'recherche-lineaire-boucle',
    titre: 'Recherche linéaire dans une boucle',
    ressource: 'CPU',
    gravite: 'basse',
    langages: ACCOLADES,
    contexte: 'boucle',
    motif: /\.(?:includes|indexOf|Contains)\s*\(\s*[\w$.]+\s*\)/,
    correctif: 'Si la collection est un tableau, la transformer une fois en Set (ou HashSet) : la recherche passe de O(n) à O(1).',
  },
  {
    id: 'ecouteur-boucle',
    titre: 'Écouteur ajouté dans une boucle',
    ressource: 'mémoire',
    gravite: 'moyenne',
    langages: JS,
    contexte: 'boucle',
    motif: /\.addEventListener\s*\(/,
    correctif: 'Un seul écouteur délégué sur le parent, ou l’ajouter une fois : chaque passage en ajoute un de plus, jamais retiré.',
  },
  {
    id: 'console-rendu',
    titre: 'Journal écrit à chaque image',
    ressource: 'CPU',
    gravite: 'basse',
    langages: JS,
    contexte: 'rendu',
    motif: /\bconsole\.(?:log|info|debug|table)\s*\(/,
    correctif: 'Retirer le journal de la boucle de rendu, ou l’échantillonner (une fois par seconde).',
  },
  {
    id: 'polling',
    titre: 'Interrogation du serveur à intervalle fixe',
    ressource: 'réseau',
    gravite: 'moyenne',
    langages: JS,
    contexte: 'intervalle',
    motif: /\bfetch\s*\(/,
    correctif: 'Préférer un flux d’événements (SSE, WebSocket) ; sinon suspendre quand l’onglet est caché (document.hidden) et espacer en l’absence de changement.',
  },
  {
    id: 'httpclient-boucle',
    titre: 'Client HTTP créé dans une boucle',
    ressource: 'réseau',
    gravite: 'haute',
    langages: ['cs', 'java'],
    contexte: 'boucle',
    motif: /\bnew\s+HttpClient\s*\(|\bHttpClient\.newHttpClient\s*\(/,
    correctif: 'Un seul client partagé (statique ou injecté) : chaque nouveau client ouvre de nouvelles connexions.',
  },
  {
    id: 'linq-count',
    titre: 'Count() pour tester qu’une collection n’est pas vide',
    ressource: 'CPU',
    gravite: 'basse',
    langages: ['cs'],
    contexte: null,
    motif: /\.Count\(\)\s*(?:>|!=)\s*0/,
    correctif: '.Any() s’arrête au premier élément au lieu de tout compter.',
  },
  {
    id: 'iterrows',
    titre: 'Parcours ligne à ligne d’un tableau de données',
    ressource: 'CPU',
    gravite: 'moyenne',
    langages: ['py'],
    contexte: null,
    motif: /\.(?:iterrows|itertuples)\s*\(/,
    correctif: 'Opérations vectorisées (colonnes entières) au lieu d’une boucle Python par ligne.',
  },
  {
    id: 'import-complet',
    titre: 'Bibliothèque entière importée pour quelques fonctions',
    ressource: 'réseau',
    gravite: 'moyenne',
    langages: JS,
    contexte: null,
    brut: true,
    motif: /\bfrom\s+["'](?:lodash|moment|rxjs|date-fns)["']|\brequire\s*\(\s*["'](?:lodash|moment)["']\s*\)/,
    correctif: 'Importer seulement la fonction utile (lodash-es/debounce), ou la remplacer par l’API native (Intl.DateTimeFormat, structuredClone).',
  },
];

/** Règles évaluées sur le fichier entier (comptes, absences). */
export const REGLES_FICHIER = [
  {
    id: 'lumieres-nombreuses',
    titre: 'Trop de lumières dynamiques',
    ressource: 'GPU',
    gravite: 'moyenne',
    langages: JS,
    correctif: 'Au-delà de 3 ou 4 lumières ponctuelles, cuire l’éclairage (lightmap) ou fusionner les sources.',
    verifier(analyse) {
      const motif = /\bnew\s+(?:THREE\.)?(?:PointLight|SpotLight)\s*\(/g;
      const lignes = [];
      analyse.lignesMasquees.forEach((l, i) => { if (motif.test(l)) lignes.push(i + 1); motif.lastIndex = 0; });
      return lignes.length > 3 ? [lignes[3]] : [];
    },
  },
  {
    id: 'verification-shaders',
    titre: 'Vérification des shaders laissée active en production',
    ressource: 'GPU',
    gravite: 'basse',
    langages: JS,
    correctif: 'renderer.debug.checkShaderErrors = false hors développement : la vérification relit le résultat de chaque compilation et la rend bloquante.',
    verifier(analyse) {
      if (analyse.masque.includes('checkShaderErrors')) return [];
      const n = analyse.lignesMasquees.findIndex((l) => /\bnew\s+(?:THREE\.)?WebGLRenderer\s*\(/.test(l));
      return n === -1 ? [] : [n + 1];
    },
  },
  {
    id: 'revalidation-sans-empreinte',
    titre: 'Page en no-cache sans empreinte de version (ETag)',
    ressource: 'réseau',
    gravite: 'moyenne',
    langages: JS,
    correctif: 'Garder ou calculer un ETag pour toute réponse en no-cache : sans lui, pas de 304, et la page entière repart à chaque visite.',
    verifier(analyse) {
      const t = analyse.texte;
      if (!/no-cache/i.test(t)) return [];
      const etagCoupe = /['"]etag['"]\s*,\s*false|\betag\s*:\s*false/i.test(t);
      const reponseFaite = /\bnew\s+Response\s*\(/.test(t) && !/etag|last-modified/i.test(t);
      if (!etagCoupe && !reponseFaite) return [];
      return [analyse.lignes.findIndex((l) => /no-cache/i.test(l)) + 1];
    },
  },
  {
    id: 'minuterie-sans-arret',
    titre: 'Minuterie jamais arrêtée',
    ressource: 'CPU',
    gravite: 'moyenne',
    langages: JS,
    correctif: 'Garder l’identifiant de setInterval et appeler clearInterval quand la vue disparaît ou que l’onglet est caché.',
    verifier(analyse) {
      if (analyse.masque.includes('clearInterval')) return [];
      const n = analyse.lignesMasquees.findIndex((l) => /\bsetInterval\s*\(/.test(l));
      return n === -1 ? [] : [n + 1];
    },
  },
  {
    id: 'rendu-hors-ecran',
    titre: 'Boucle de rendu qui tourne même invisible',
    ressource: 'GPU',
    gravite: 'moyenne',
    langages: JS,
    correctif: 'Suspendre la boucle quand le canevas sort de l’écran (IntersectionObserver) ou quand l’onglet est caché, et ne redessiner que si quelque chose a bougé.',
    verifier(analyse) {
      const m = analyse.masque;
      const boucle = /\b(?:requestAnimationFrame|setAnimationLoop)\s*\(/.test(m) && /\.render\s*\(/.test(m);
      if (!boucle || /IntersectionObserver|visibilitychange|document\.hidden/.test(analyse.texte)) return [];
      const n = analyse.lignesMasquees.findIndex((l) => /\b(?:requestAnimationFrame|setAnimationLoop)\s*\(/.test(l));
      return [n + 1];
    },
  },
];

/** Règles sur les pages HTML : poids et nombre de requêtes du chargement. */
export const REGLES_HTML = [
  {
    id: 'image-sans-lazy',
    titre: 'Image chargée même hors de l’écran',
    ressource: 'réseau',
    gravite: 'basse',
    motif: /<img\b[^>]*>/gi,
    defaut: (balise) => !/\bloading\s*=/i.test(balise),
    correctif: 'Ajouter loading="lazy" aux images sous la ligne de flottaison (pas à la première).',
  },
  {
    id: 'image-sans-dimensions',
    titre: 'Image sans dimensions',
    ressource: 'CPU',
    gravite: 'basse',
    motif: /<img\b[^>]*>/gi,
    defaut: (balise) => !(/\bwidth\s*=/i.test(balise) && /\bheight\s*=/i.test(balise)),
    correctif: 'Donner width et height : le navigateur réserve la place et évite de recalculer la mise en page au chargement.',
  },
  {
    id: 'script-bloquant',
    titre: 'Script qui bloque l’affichage',
    ressource: 'réseau',
    gravite: 'moyenne',
    motif: /<script\b[^>]*>/gi,
    defaut: (balise) => /\bsrc\s*=/i.test(balise) && !/\b(?:defer|async)\b|type\s*=\s*["']?module/i.test(balise),
    correctif: 'Ajouter defer (ou type="module") : la page s’affiche sans attendre le script.',
  },
  {
    id: 'video-autoplay',
    titre: 'Vidéo lancée et téléchargée d’office',
    ressource: 'réseau',
    gravite: 'moyenne',
    motif: /<video\b[^>]*>/gi,
    defaut: (balise) => /\bautoplay\b/i.test(balise) && !/preload\s*=\s*["']?none/i.test(balise),
    correctif: 'Pas de lecture automatique : preload="none", une affiche (poster) et un bouton lecture.',
  },
  {
    id: 'ressource-tierce',
    titre: 'Police ou script chargé depuis un service tiers',
    ressource: 'réseau',
    gravite: 'basse',
    motif: /<(?:link|script)\b[^>]*>/gi,
    defaut: (balise) => /fonts\.googleapis\.com|cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com/i.test(balise),
    correctif: 'Servir la ressource depuis le site (une connexion de moins, et pas de fuite de visite vers un tiers).',
  },
];

/** Seuils de poids des fichiers médias, en octets. */
export const SEUILS_MEDIAS = {
  image: 200 * 1024,
  gif: 100 * 1024,
  video: 5 * 1024 * 1024,
};

export const REGLE_MEDIA = {
  id: 'media-lourd',
  titre: 'Fichier média trop lourd',
  ressource: 'réseau',
  gravite: 'moyenne',
  correctif: 'Recompresser (AVIF ou WebP pour les images, H.264 ou AV1 à débit maîtrisé pour les vidéos), redimensionner à la taille affichée, remplacer un GIF animé par une vidéo.',
};

/** Toutes les règles, pour la documentation et les tests de cohérence. */
export const TOUTES_LES_REGLES = [...REGLES_LIGNE, ...REGLES_FICHIER, ...REGLES_HTML, REGLE_MEDIA];
