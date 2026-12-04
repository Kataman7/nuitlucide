# Catalogue des règles GreenSkill

Chaque règle décrit un motif de code qui consomme plus que nécessaire : la ressource gaspillée, le contexte où il coûte (une boucle, chaque image d'une animation, chaque requête d'un serveur), un exemple fautif, le correctif type et la façon de mesurer le gain.

Le script `scripts/detecter.mjs` repère ces motifs. Il ne lit pas le code comme un compilateur : c'est l'assistant qui confirme chaque cas en lisant le code, puis corrige. Un faux positif confirmé se marque `// greenskill-ignore : raison` sur la ligne ou celle du dessus.

Légende des contextes :
- **image** : dans une fonction appelée à chaque image (passée à `requestAnimationFrame` ou `setAnimationLoop`), donc 60 fois par seconde ou plus ;
- **boucle** : dans un `for`, `while`, `foreach` ou un rappel de `forEach`, `map`, `filter`, `reduce`… (les boucles de rendu comptent aussi) ;
- **route** : dans le gestionnaire d'une route serveur (`app.get`, `router.post`…), donc à chaque requête ;
- **partout** : le motif coûte où qu'il soit.

## 1. Animation et 3D (navigateur)

Une boucle de rendu tourne 60 à 120 fois par seconde. Tout ce qui y est fait se multiplie par 3 600 à 7 200 par minute, et chaque milliseconde gagnée par image est du processeur ou de la carte graphique qui travaille moins.

### `alloc-rendu` : allocation d'objets à chaque image
- Ressource : mémoire (puis CPU, par le ramasse-miettes). Gravité haute. Contexte : image. Langage : JS.
- Fautif :
  ```js
  function animer() {
    requestAnimationFrame(animer);
    const cible = new THREE.Vector3(x, y, z);   // un objet neuf à chaque image
    camera.lookAt(cible);
  }
  ```
- Correctif :
  ```js
  const cible = new THREE.Vector3();             // créé une fois
  function animer() {
    requestAnimationFrame(animer);
    camera.lookAt(cible.set(x, y, z));
  }
  ```
- Coût évité : des milliers d'objets éphémères par seconde, et les pauses du ramasse-miettes qui font sauter des images.
- Mesure : nombre de passages du ramasse-miettes et mémoire allouée sur 10 s (`Performance.getMetrics` : `JSHeapUsedSize`, onglet Mémoire), écart type du temps d'image.

### `ressource-gpu-rendu` : géométrie, matériau ou texture créés à chaque image
- Ressource : GPU (mémoire vidéo, envois vers la carte). Gravité haute. Contexte : image. Langage : JS.
- Fautif : `mesh.geometry = new THREE.BoxGeometry(l, 1, 1);` dans la boucle.
- Correctif : créer la géométrie une fois et changer `mesh.scale`, ou modifier ses attributs (`attributes.position.needsUpdate = true`) ; appeler `.dispose()` sur toute ressource remplacée.
- Coût évité : un envoi de données vers la carte graphique à chaque image et une fuite de mémoire vidéo.
- Mesure : `renderer.info.memory.geometries` et `.textures` stables dans le temps.

### `taille-rendu` : résolution ou taille du rendu redéfinie à chaque image
- Ressource : GPU. Gravité haute. Contexte : image. Langage : JS.
- Fautif : `renderer.setPixelRatio(devicePixelRatio); renderer.setSize(w, h);` dans `animer()`.
- Correctif :
  ```js
  function redimensionner() {
    const ratio = Math.min(devicePixelRatio, 1.5);
    if (ratio !== renderer.getPixelRatio()) renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight);
  }
  addEventListener('resize', redimensionner);
  ```
- Coût évité : chaque appel réalloue le tampon d'image et peut recompiler l'état du contexte.
- Mesure : temps d'image moyen et 95e centile avant/après (`?perf=1` ou `performance.now()` autour du rendu).

### `pixel-ratio-non-plafonne` : densité de pixels non plafonnée
- Ressource : GPU. Gravité haute. Contexte : partout. Langage : JS.
- Fautif : `renderer.setPixelRatio(window.devicePixelRatio);`
- Correctif : `renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));`
- Coût évité : sur un téléphone de densité 3, le rendu calcule 9 pixels pour 1 ; plafonné à 1,5, il en calcule 2,25, soit 4 fois moins de travail par image pour une différence à peine visible en mouvement.
- Mesure : temps d'image avec un écran émulé de densité 3 (`deviceScaleFactor: 3`), avant/après.

### `relecture-gpu` : relecture synchrone du GPU dans une boucle
- Ressource : GPU et CPU (attente). Gravité haute. Contexte : boucle. Langage : JS.
- Fautif : `gl.readPixels(...)`, `ctx.getImageData(...)` ou `renderer.readRenderTargetPixels(...)` à chaque image.
- Correctif : relire rarement (sur un clic, une fois par seconde), en asynchrone (`readRenderTargetPixelsAsync`), ou calculer la donnée côté CPU (un lancer de rayon au lieu d'un tampon de sélection).
- Coût évité : le processeur attend que la carte graphique ait fini toute sa file de travail : le parallélisme CPU/GPU disparaît.
- Mesure : temps d'image ; dans le profil de performance, les attentes « GPU » sur le fil principal.

### `lumiere-boucle` et `lumieres-nombreuses` : lumières dynamiques en trop
- Ressource : GPU. Gravité haute (dans une boucle) ou moyenne (plus de 3 dans un fichier). Langage : JS.
- Fautif : une `PointLight` par lampe du décor, créées dans une boucle.
- Correctif : cuire l'éclairage fixe dans une texture (lightmap) et garder 1 à 3 lumières dynamiques ; simuler les autres par un matériau émissif.
- Coût évité : le coût de chaque pixel éclairé croît avec le nombre de lumières, et chaque changement de nombre recompile les shaders.
- Mesure : temps d'image et nombre de programmes de shader (`renderer.info.programs.length`).

### `etat-shader-rendu` : état de compilation des shaders lu à chaque image
- Ressource : GPU (compilation forcée, image bloquée). Gravité haute. Contexte : image. Langage : JS.
- Fautif : `if (renderer.isReady?.(scene, camera)) afficher();` ou `gl.getProgramParameter(p, gl.LINK_STATUS)` dans la boucle.
- Correctif : compiler à l'avance, hors de la boucle : `await renderer.compileAsync(scene, camera);` puis démarrer l'animation.
- Coût évité : le pilote doit finir la compilation sur-le-champ ; sous ANGLE (Chrome sous Windows), nous avons mesuré 0,3 à 1,8 s bloquées par image au premier rendu.
- Mesure : nombre d'images de plus de 100 ms pendant les 5 premières secondes.

### `verification-shaders` : vérification des shaders laissée active en production
- Ressource : GPU. Gravité basse. Contexte : fichier qui crée un `WebGLRenderer`. Langage : JS.
- Correctif : `renderer.debug.checkShaderErrors = false;` en production (le garder en développement).
- Coût évité : chaque compilation devient bloquante, car le résultat est relu aussitôt.
- Mesure : durée du premier rendu complet.

### `mise-en-page-rendu` : mise en page forcée à chaque image
- Ressource : CPU. Gravité moyenne. Contexte : image. Langage : JS.
- Fautif : `const h = conteneur.offsetHeight;` ou `getBoundingClientRect()` dans la boucle.
- Correctif : lire les dimensions une fois, puis sur `resize` (ou avec un `ResizeObserver`).
- Coût évité : le navigateur recalcule la mise en page de la page entière avant de répondre.
- Mesure : durée « Layout » dans le profil de performance.

### `console-rendu` : journal écrit à chaque image
- Ressource : CPU. Gravité basse. Contexte : image. Langage : JS.
- Correctif : supprimer, ou n'écrire qu'une fois par seconde.
- Mesure : temps d'image avec la console ouverte.

### `rendu-hors-ecran` : boucle de rendu qui tourne même invisible
- Ressource : GPU. Gravité moyenne. Contexte : fichier. Langage : JS.
- Fautif : une boucle `requestAnimationFrame` qui redessine toujours, même quand le canevas est sorti de l'écran ou que rien ne bouge.
- Correctif :
  ```js
  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) planifier(); }).observe(canvas);
  function planifier() { if (visible && !attente) attente = requestAnimationFrame(rendre); }
  ```
  et ne redessiner que si la caméra ou la scène a changé (rendu à la demande).
- Coût évité : 100 % du travail graphique pendant tout le temps où l'animation n'est pas regardée.
- Mesure : utilisation CPU/GPU, canevas hors écran, sur 30 s.

## 2. Interface (DOM)

### `variable-css-animee` : propriété CSS personnalisée réécrite à chaque image
- Ressource : CPU (recalcul des styles). Gravité moyenne. Contexte : image. Langage : JS (et la feuille de styles).
- Fautif : `main.style.setProperty('--lx', x + 'px')` à chaque image, avec `--lx` lu par un dégradé ; `--lx` n'est pas déclarée, donc héritée par toute la page.
- Correctif :
  ```css
  @property --lx { syntax: '<length-percentage>'; inherits: false; initial-value: 50%; }
  /* héritage explicite pour les seuls calques qui en ont besoin */
  .eclairage > .calque, .eclairage::before { --lx: inherit; }
  ```
- Coût évité : le navigateur recalcule le style de chaque descendant du conteneur, à chaque image. Mesuré sur notre visite sans 3D (des dizaines d'œuvres) : recalcul des styles de 354 à 66 ms par seconde (−81 %), fil principal de 621 à 313 ms par seconde, image identique au pixel près.
- Mesure : `stylesMsParSeconde` de `greenskill-mesurer` pendant que l'animation tourne ; comparer les images avant/après (SSIM) pour prouver que rien ne change à l'œil.
- Leçon : inverser l'ordre des lectures et des écritures ne gagne rien ici, car la propriété ne touche que la peinture : aucune mise en page n'est forcée. Seule la mesure montre où part le temps.

### `dom-boucle` : recherche dans le DOM répétée dans une boucle
- Ressource : CPU. Gravité moyenne. Contexte : boucle. Langage : JS.
- Fautif : `for (...) document.querySelector('#liste').append(li);`
- Correctif : `const liste = document.querySelector('#liste');` avant la boucle.
- Mesure : `performance.now()` autour de la boucle.

### `innerhtml-boucle` : innerHTML enrichi dans une boucle
- Ressource : CPU. Gravité haute. Contexte : boucle. Langage : JS.
- Fautif : `for (const o of oeuvres) liste.innerHTML += `<li>${o.titre}</li>`;`
- Correctif : `liste.innerHTML = oeuvres.map((o) => `<li>${echapper(o.titre)}</li>`).join('');` ou un `DocumentFragment`.
- Coût évité : à chaque `+=`, le navigateur resérialise tout le contenu existant, le réanalyse et reconstruit les nœuds : coût quadratique.
- Mesure : temps de construction de la liste pour 1 000 éléments.

### `ecouteur-boucle` : écouteur ajouté dans une boucle
- Ressource : mémoire. Gravité moyenne. Contexte : boucle. Langage : JS.
- Fautif : un `addEventListener` par carte, dans une fonction relancée à chaque rafraîchissement.
- Correctif : un seul écouteur délégué sur le parent (`parent.addEventListener('click', (e) => e.target.closest('.carte'))`).
- Coût évité : des fonctions jamais libérées et des appels en double après chaque rafraîchissement.
- Mesure : `getEventListeners(parent)` dans la console ; mémoire après 10 rafraîchissements.

### `minuterie-sans-arret` : minuterie jamais arrêtée
- Ressource : CPU. Gravité moyenne. Contexte : fichier. Langage : JS.
- Correctif : garder l'identifiant, `clearInterval` quand la vue disparaît ; suspendre quand `document.hidden`.
- Mesure : nombre de réveils du processeur sur 1 min onglet caché.

### `polling` : interrogation du serveur à intervalle fixe
- Ressource : réseau. Gravité moyenne. Contexte : rappel de `setInterval`. Langage : JS.
- Fautif : `setInterval(() => fetch('/api/compteur'), 1000);`
- Correctif : flux d'événements (`EventSource`, WebSocket) ; à défaut, intervalle qui s'allonge sans changement et pause onglet caché.
- Coût évité : 3 600 requêtes par heure et par visiteur, presque toutes inutiles.
- Mesure : nombre de requêtes et octets transférés sur 5 min.

## 3. Réseau, base de données et fichiers

### `requete-boucle` : appel réseau dans une boucle
- Ressource : réseau. Gravité haute. Contexte : boucle. Langages : JS, C#, Java, Python.
- Fautif : `for (const id of ids) resultats.push(await (await fetch(`/api/oeuvres/${id}`)).json());`
- Correctif : une requête de lot (`/api/oeuvres?ids=1,2,3`) ; sinon parallèle borné par paquets de 4 à 6 ; cache pour ce qui ne change pas.
- Coût évité : N allers-retours, N en-têtes, N connexions potentielles.
- Mesure : nombre de requêtes, octets transférés et durée totale.

### `requete-base-boucle` : requête à la base dans une boucle (N+1)
- Ressource : E/S base. Gravité haute. Contexte : boucle. Langages : JS, C#, Java, Python.
- Fautif : `for (const s of salles) s.oeuvres = await Oeuvre.findAll({ where: { salle: s.id } });`
- Correctif : une requête `WHERE salle IN (...)` ou une jointure (`include`), puis regroupement en mémoire.
- Mesure : nombre de requêtes SQL par page (journal de requêtes) et temps de réponse.

### `await-boucle` : attentes successives dans une boucle
- Ressource : réseau (temps d'attente). Gravité moyenne. Contexte : `for` ou `while`. Langage : JS.
- Fautif : `for (const u of urls) await telecharger(u);`
- Correctif si les opérations sont indépendantes : `await Promise.all(paquet.map(telecharger))` par paquets bornés. Si l'ordre compte (animation, limite d'API), c'est un faux positif : le marquer `greenskill-ignore`.
- Mesure : durée totale.

### `fichier-synchrone` : lecture ou écriture de fichier synchrone dans une route ou une boucle
- Ressource : E/S disque. Gravité haute. Contexte : route ou boucle. Langage : JS (Node).
- Fautif : `app.get('/oeuvres', (req, res) => res.json(JSON.parse(readFileSync('oeuvres.json'))));`
- Correctif : lire une fois au démarrage (ou cache invalidé à la modification), sinon `await readFile`.
- Coût évité : un accès disque et une analyse JSON par requête, et le serveur bloqué pendant ce temps.
- Mesure : requêtes par seconde et latence (`autocannon`), CPU du processus.

### `fichier-boucle` : fichier ouvert dans une boucle
- Ressource : E/S disque. Gravité moyenne. Contexte : boucle. Langages : Python, C#, Java.
- Correctif : ouvrir une fois hors de la boucle ; lire le contenu une fois.

### `httpclient-boucle` : client HTTP créé dans une boucle
- Ressource : réseau. Gravité haute. Contexte : boucle. Langages : C#, Java.
- Fautif : `foreach (var u in urls) { using var c = new HttpClient(); ... }`
- Correctif : un `HttpClient` statique ou injecté (`IHttpClientFactory`).
- Coût évité : une poignée de main TCP et TLS par appel, et l'épuisement des ports.

### `import-complet` : bibliothèque entière importée pour quelques fonctions
- Ressource : réseau (poids téléchargé et analysé). Gravité moyenne. Contexte : partout. Langage : JS.
- Fautif : `import _ from 'lodash';` pour `_.debounce`.
- Correctif : `import debounce from 'lodash-es/debounce';` ou l'API native (`structuredClone`, `Intl.DateTimeFormat`, `Array.prototype.flat`).
- Mesure : poids du paquet (Ko compressés) avant/après.

### `revalidation-sans-empreinte` : page en `no-cache` sans ETag
- Ressource : réseau. Gravité moyenne. Contexte : serveur ou Worker. Langage : JS.
- Fautif : `res.set('Cache-Control', 'no-cache')` avec `app.set('etag', false)`, ou `new Response(html, { headers: { 'Cache-Control': 'no-cache' } })` sans `ETag`.
- Pourquoi : `no-cache` veut dire « redemande-moi avant d'utiliser ta copie ». Sans empreinte (ETag) ni date (`Last-Modified`), le serveur ne peut pas répondre 304 « rien n'a changé » : la page entière repart à chaque visite.
- Correctif : garder l'ETag de l'origine quand on réécrit la réponse (proxy, Worker, réécriture HTML d'un CDN), ou en calculer un ; ne pas désactiver celui d'Express.
- Cas mesuré (Nuit Lucide, 3 décembre) : des réglages du CDN qui réécrivaient le HTML retiraient l'ETag ; une revisite de la visite sans 3D transférait 41 Ko, dont 35 Ko pour la page. ETag rétabli : 304 sans corps, revisite à 6 Ko.
- Mesure : `curl -sI -H "Accept: text/html" <url>` doit montrer un `ETag` ; revisite avec `If-None-Match` : 304 et 0 octet.

## 4. Calcul et mémoire

### `concat-boucle` : concaténation de chaînes dans une boucle
- Ressource : mémoire et CPU. Gravité moyenne. Contexte : boucle. Langages : JS, C#, Java, Python.
- Fautif (C#) :
  ```csharp
  string rapport = "";
  foreach (var l in lignes) rapport += $"{l.Nom};{l.Valeur}\n";
  ```
- Correctif :
  ```csharp
  var sb = new StringBuilder();
  foreach (var l in lignes) sb.Append(l.Nom).Append(';').Append(l.Valeur).Append('\n');
  var rapport = sb.ToString();
  ```
  En JS et Python : accumuler dans un tableau puis `join`.
- Coût évité : chaque `+=` recopie toute la chaîne : coût quadratique en temps et en mémoire.
- Mesure : temps et mémoire pour 10 000 lignes.

### `json-clone` : copie profonde par JSON
- Ressource : CPU. Gravité moyenne. Contexte : partout. Langage : JS.
- Correctif : `structuredClone(objet)`.
- Mesure : `performance.now()` sur 1 000 copies.

### `json-boucle` : sérialisation JSON répétée dans une boucle
- Ressource : CPU. Gravité basse. Contexte : boucle. Langage : JS.
- Correctif : sérialiser le résultat final une seule fois ; garder l'objet plutôt que son texte.

### `regex-boucle` : expression régulière recompilée dans une boucle
- Ressource : CPU. Gravité moyenne. Contexte : boucle. Langages : JS, C#, Java, Python.
- Correctif : constante compilée une fois hors de la boucle (`static readonly Regex`, `Pattern` statique, `re.compile` au niveau du module).

### `recherche-lineaire-boucle` : recherche linéaire dans une boucle
- Ressource : CPU. Gravité basse. Contexte : boucle. Langages : JS, C#, Java.
- Fautif : `for (const o of oeuvres) if (favoris.includes(o.id)) ...`
- Correctif : `const fav = new Set(favoris);` puis `fav.has(o.id)` (O(1) au lieu de O(n)). Faux positif si la collection est une chaîne ou très petite.

### `linq-count` : Count() pour tester qu'une collection n'est pas vide
- Ressource : CPU. Gravité basse. Contexte : partout. Langage : C#.
- Correctif : `.Any()`.

### `iterrows` : parcours ligne à ligne d'un tableau de données
- Ressource : CPU. Gravité moyenne. Contexte : partout. Langage : Python (pandas).
- Correctif : opérations vectorisées sur des colonnes entières.

## 5. Pages HTML et médias

### `image-sans-lazy` : image chargée même hors de l'écran
- Ressource : réseau. Gravité basse. Correctif : `loading="lazy"` sauf pour l'image du premier écran.
- Mesure : octets transférés au chargement, sans défilement.

### `image-sans-dimensions` : image sans dimensions
- Ressource : CPU (mise en page recalculée). Gravité basse. Correctif : attributs `width` et `height`.

### `script-bloquant` : script qui bloque l'affichage
- Ressource : réseau. Gravité moyenne. Correctif : `defer` ou `type="module"`.
- Mesure : délai avant premier affichage.

### `video-autoplay` : vidéo lancée et téléchargée d'office
- Ressource : réseau. Gravité moyenne. Correctif : `preload="none"`, une affiche et un bouton lecture.

### `ressource-tierce` : police ou script chargé depuis un service tiers
- Ressource : réseau. Gravité basse. Correctif : servir le fichier depuis le site.

### `media-lourd` : fichier média trop lourd
- Ressource : réseau. Gravité moyenne. Seuils : 200 Ko par image, 100 Ko par GIF, 5 Mo par vidéo.
- Correctif : AVIF ou WebP à la taille affichée (`cwebp -q 75`, `avifenc`), vidéo H.264 ou AV1 à débit maîtrisé, GIF animé remplacé par une vidéo.
- Mesure : octets transférés pour la page.
