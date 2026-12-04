# Nuit Lucide

**Le musée des réussites de l'Humanité, de 2026 à 2046.** La nuit, les souvenirs du futur dorment dans le noir : ta lampe les réveille.

Projet de l'équipe **LUCIA CAMINOS** (ESIEA Paris) pour la Nuit de l'Info 2026, la 20ᵉ édition.

| Visiter | Adresse |
|---|---|
| Pour le jury, en 5 minutes | https://nuitlucide.fr/jury |
| Le musée | https://nuitlucide.fr |
| La visite sans 3D, complète et accessible | https://nuitlucide.fr/visite |
| La machine à souvenirs | https://nuitlucide.fr/machine |
| Le labo de vérification (Data Detective) | https://nuitlucide.fr/labo/ |
| Le serveur MCP (pour une IA) | https://nuitlucide.fr/mcp |
| Le musée en texte, dans un terminal | `curl nuitlucide.fr` |

Aucun compte, aucune installation.

## Lancer le projet

```bash
npm ci
npm run dev        # http://localhost:3000
npm test           # tests et couverture
```

Node 20 ou plus récent. Aucune étape de build : le site est en HTML, CSS et JavaScript natifs, servi par Express 5.

## Organisation du code

| Dossier | Contenu |
|---|---|
| `src/` | Serveur : routes, données du musée, labo, rendu texte, serveur MCP |
| `src/data/` | La seule source des données : œuvres, salles, éditions de la Nuit de l'Info. Le site, la visite sans 3D, le serveur MCP et le labo lisent les mêmes fichiers. |
| `www/` | Site : pages, styles, scripts du navigateur |
| `edge/` | Service en Europe : pages servies au plus près du visiteur, relais vers le serveur, copie de secours, manette, garde du guide |
| `greenskill/` | Les skills d'éco-conception du code (défi GreenSkill) |
| `test/` | Tests (Vitest) |
| `deploy/` | Mise en ligne automatique sur le serveur |

## Hébergement

Le site est servi depuis l'Europe par un Worker Cloudflare (`edge/`). Les pages, les styles, les scripts et Three.js partent du centre de données le plus proche du visiteur. Seul ce que calcule le serveur Node, hébergé au Canada, lui est relayé : API, visite, serveur MCP, guide, rendu texte pour curl. Si ce serveur tombe, l'accueil et le musée 3D restent servis par l'edge, la visite, les données du musée et le labo sont resservis depuis une copie rafraîchie toutes les 15 minutes, et les écritures répondent proprement 503. La manette (le téléphone qui pilote l'écran) passe par un Durable Object, sans aller-retour au Canada.

Premier octet mesuré le 3 décembre à 20h08, connexion chaude, médiane de 12 requêtes :

| Adresse | Serveur seul | Avec l'edge |
|---|---|---|
| `/` | 153 ms | 60 ms |
| `/musee/` | 147 ms | 42 ms |
| `/visite` | 145 ms | 50 ms |
| `/api/musee` | 139 ms | 48 ms |
| Manette, téléphone → écran | 124 ms | 20 ms |

Qui a servi la page, et quelle version de `main` : `curl -s -D - -o /dev/null -A "Mozilla/5.0" -H "Accept: text/html" https://nuitlucide.fr/musee/` renvoie `X-Nuitlucide-Edge: statique` et `X-Nuitlucide-Version` (le commit en ligne). Un client terminal, lui, reçoit le musée en texte depuis le serveur.

Le musée partagé passe par des Durable Objects en Europe. À l'essai, 12 visiteurs envoyant 10 positions par seconde : 12 012 positions reçues sur 12 012, 25 ms de médiane d'un visiteur à l'autre, et 59 à 60 images par seconde avec 11 silhouettes à l'écran sur une carte graphique Iris Xe. Coût : rien au-delà de l'abonnement Workers.

Le guide-conservateur appelle une API payante. À l'edge, chaque question (`POST /api/assistant`) passe une vérification Turnstile invisible, sans case à cocher. Sans jeton valide, la question passe encore, dans une limite de 50 par jour pour tout le site, puis le guide répond 429. Code : `edge/garde.js`, tests `test/edge/`.

## Serveur MCP

Le musée se visite aussi par une IA. Le serveur MCP est en ligne, en HTTP, sans identifiant : `https://nuitlucide.fr/mcp`.

```bash
# Claude Code
claude mcp add --transport http nuit-lucide https://nuitlucide.fr/mcp
```

```json
// Cursor : .cursor/mcp.json
{ "mcpServers": { "nuit-lucide": { "url": "https://nuitlucide.fr/mcp" } } }

// VS Code : .vscode/mcp.json
{ "servers": { "nuit-lucide": { "type": "http", "url": "https://nuitlucide.fr/mcp" } } }
```

Sans client :

```bash
curl -s https://nuitlucide.fr/mcp -H "content-type: application/json" \
  -H "accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

| Outil | Ce qu'il fait | Agit ? |
|---|---|---|
| `chercher_oeuvre` | Cherche un souvenir par mots (racines comprises), salle, années (`depuis`, `jusqua`) ou présence d'une source (`avecSource`) | non |
| `decrire_salle` | Le plan du musée, ou une salle et ses œuvres | non |
| `raconter_oeuvre` | Le cartel complet du souvenir, sa racine (la réussite réelle dont il est né, avec sa source datée), le nombre de réveils | non |
| `lancer_visite` | Un parcours de 3 à 8 œuvres sur un thème, du réel vers le futur | non |
| `reveiller_souvenir` | Réveille un souvenir : ajoute 1 au compteur collectif affiché sur le site | **oui** |
| `composer_visite_guidee` | Publie un parcours de 2 à 8 œuvres choisies par l'assistant, dans son ordre, sous un code de six caractères : page `https://nuitlucide.fr/parcours/<code>` (en texte pour curl) et JSON `/api/visites/<code>` | **oui** |
| `guider_visite` | Emmène le visiteur devant une œuvre ou dans une salle du musée 3D, sur son ordinateur, avec le code affiché sous « Piloter avec mon téléphone » ; l'écran demande « Y aller ? » avant chaque déplacement | **oui** |
| `deposer_souvenir_futur` | Compose un souvenir du futur avec les listes fermées de la borne et l'accroche au mur public ([`/exposition`](https://nuitlucide.fr/exposition)) après confirmation | **oui** |

Le compteur se lit sur https://nuitlucide.fr/api/souvenirs.

En plus des outils, trois invites prêtes à l'emploi (`visite_guidee`, `reussite_reelle`, qui propose les salles à la saisie, et `trois_heures_du_matin`) et des ressources à lire : `musee://plan`, `musee://compteur` et `musee://oeuvre/{id}`, le cartel de chacune des 40 œuvres avec sa racine réelle.

## Défis et justifications

### Le musée (sujet national)

Nuit Lucide répond au sujet « Votre musée des réussites de l'Humanité, 2026 → 2046 » par un seul univers : la nuit, les souvenirs du futur dorment dans le noir, et la lampe du visiteur les réveille. Une œuvre éclairée s'anime, se colore et raconte son histoire ; laissée dans le noir, elle se rendort. Le [musée en 3D](https://nuitlucide.fr/musee/) se visite à la première personne, au clavier et à la souris ou au téléphone (joystick, regard au doigt, gyroscope). On y marche à 2,6 m/s et on court deux fois plus vite : Maj maintenue, joystick poussé au bord, ou bouton « Courir » au téléphone ; le champ de vision s'élargit à la course, sauf avec `prefers-reduced-motion`. Chaque œuvre a son adresse : [`/musee/#oeuvre-film-trou-noir-2036`](https://nuitlucide.fr/musee/#oeuvre-film-trou-noir-2036) amène le visiteur face à elle. La [visite sans 3D](https://nuitlucide.fr/visite) présente les 40 œuvres dans 10 salles, en HTML sémantique où la lampe suit le focus, avec un bouton « Tout éclairer ». Le musée est une station en orbite autour de la Terre de 2046 : [`/musee/?monde=baie`](https://nuitlucide.fr/musee/?monde=baie) assoit le visiteur dans la baie d'observation, face à une Terre aux cicatrices qui se referment, qui guérit à mesure que l'on réveille des souvenirs ; sur les bancs, le conservateur parle. À la borne « Ton souvenir du futur », le visiteur fait trois choix, le guide écrit le cartel, et le souvenir rejoint le mur de la nuit (sans texte libre, [`/api/souvenirs-futur`](https://nuitlucide.fr/api/souvenirs-futur)). On n'y est jamais seul : les autres visiteurs présents apparaissent en lucioles, jusqu'à 12 par instance du musée, et leurs positions ne sont jamais stockées ; `?multi=12` montre seul onze visiteurs simulés. Dans un terminal, `curl nuitlucide.fr` présente le musée en texte de 80 colonnes, `curl -sL nuitlucide.fr/visite` toutes les salles avec la commande de chaque cartel, `curl -sL nuitlucide.fr/salle/espace` une salle et `curl -sL nuitlucide.fr/oeuvre/film-trou-noir-2036` un cartel avec sa racine et sa source, depuis les mêmes données. Les œuvres : 40 souvenirs du futur, de 2027 à 2045. 24 d'entre eux sont nés d'une réussite réelle, leur racine, que le cartel présente avec sa source datée : l'ARN messager de 2020 mène à l'atelier à vaccins de quartier de 2031, l'Accord de Paris de 2015 à la courbe qui redescend en 2033. Les données vivent à part, dans `src/data/` : la 3D, la visite, le serveur MCP, la machine et le labo lisent les mêmes fichiers. Le premier écran pèse moins de 200 Ko et ne charge Three.js qu'au clic « Entrer » (`test/musee/poids.test.js`). Pour les 20 ans de la Nuit de l'Info, 20 lucioles sont cachées dans le musée, une par édition : les vingt réunies, il est 16 h 39, tout le musée s'allume, et le visiteur revient en 2026, juste avant la 20ᵉ édition ([`/musee/?final=1`](https://nuitlucide.fr/musee/?final=1) montre ce final directement). Le musée parle aussi : 181 sons décrits dans `src/data/voix.json` et servis par [`/api/voix`](https://nuitlucide.fr/api/voix). Un conservateur de nuit accueille et annonce chaque salle, chaque œuvre se présente à son réveil et évoque la réussite réelle dont elle est née, les œuvres endormies chuchotent, une radio de 2046 donne des nouvelles, un croupier automate tient la table de jeu, et chacune des 40 œuvres a son audiodescription. Rien ne se joue sans que le visiteur ait choisi le son, et chaque voix a ses sous-titres exacts. Sur l'accueil, « Voir la bande-annonce » ouvre un film de 47 secondes, sous-titré, chargé seulement au clic et jamais lu automatiquement.

### Développez façon TPS (Toyota)

Le dépôt est notre ligne de production. Chaque push sur `main` lance la chaîne qualité Toyota (tests, SonarCloud, audit des dépendances) par le fichier d'appel fourni, inchangé : son empreinte est scellée dans `.github/toyota-workflow.sha256` et vérifiée avant chaque push. `main` est protégée par un ruleset : on y entre seulement par une pull request dont les deux contrôles obligatoires sont verts, « Tests et couverture » (Vitest, couverture d'au moins 80 % des lignes, fonctions et instructions de tout le code, puis `npm audit` sans faille haute ou critique) et « Quality Gate SonarCloud » (même paramétrage que le scan Toyota de `main` : un gate rouge bloque la fusion). Preuve : `gh api repos/nuit-lucide/nuitlucide/rulesets/28615366`. Depuis le socle posé à 17h50, tout est entré sur `main` par pull request : 57 fusions à 20h20, aucune poussée directe. Les installations npm de la CI et de l'image du serveur se font sans scripts de cycle de vie (`--ignore-scripts`). En local, `node test/outils/garde-fou.mjs` rejoue les mêmes contrôles avant chaque push, et refuse un secret, un `Math.random()` (point chaud Sonar) ou un message de commit hors format. Les fusions se font en `--merge`, jamais en squash, pour garder la trace de chaque commit : la trajectoire se suit sur le [classement](https://haingue.github.io/nuitdelinfo2026/).

### IA qu'à demander (Cyberg)

Le serveur MCP (`src/mcp/`) est branché sur les données du musée, pas sur une démo à part : ses huit outils lisent les mêmes œuvres que le site, et quatre d'entre eux agissent : `reveiller_souvenir` sur le compteur collectif que tous les visiteurs voient, `composer_visite_guidee` en publiant un parcours qu'on peut partager, et `guider_visite`, qui fait marcher le visiteur dans le musée 3D pendant que l'assistant raconte (« Emmène-moi voir le premier film d'un trou noir, mon code est … »), après un « Y aller ? » à l'écran ; le code n'est jamais deviné ni journalisé ; enfin `deposer_souvenir_futur` accroche un souvenir du futur au mur de l'exposition, composé avec les mêmes listes fermées que la borne, seulement après `confirmer: true`. Le guide-conservateur du site utilise ce même serveur : on peut donc tester sans rien installer, et il ne reçoit les outils qui agissent que si le visiteur le demande lui-même, et jamais `guider_visite`. Les noms d'outils disent ce qu'ils font, et chaque description donne quand s'en servir. Sécurité : lecture publique et deux actions sans risque, l'une ajoute 1 à un compteur, l'autre publie un parcours, et aucune ne modifie ni n'efface ce qui existe ; chacune est limitée par visiteur et par jour (pour les parcours, 6 par 10 minutes et 500 par jour) ; un parcours publié ne contient aucun texte libre, seulement des identifiants d'œuvres du musée et un titre pris dans une liste de cinq ; entrées vérifiées par des schémas stricts (longueurs, bornes, identifiants connus seulement) ; **confirmation avant d'agir**, car sans `confirmer: true`, `reveiller_souvenir` annonce son effet et ne change rien ; résultats d'outils traités comme des données et jamais comme des consignes, contre l'injection de prompt ; limite de débit sur `/mcp` ; la clé de l'API reste sur le serveur, et le guide du site est gardé contre les robots à l'edge (voir [Hébergement](#hébergement)). Preuves : `test/portes/mcp.test.js` (un `tools/call` par outil, entrées hors bornes, identifiant inconnu, réveil sans confirmation, débit) et `test/portes/visites.test.js`.

### Data Detective (BGH)

Le musée affiche que la Nuit de l'Info a été multipliée par 30,6 en participants depuis 2007. Le [labo de vérification](https://nuitlucide.fr/labo/) montre la règle (participants de la dernière édition close ÷ participants de 2007), le calcul (6 177 ÷ 202) et le tableau des vingt éditions, chaque chiffre relié à sa page d'archive. On y [rejoue une incohérence](https://nuitlucide.fr/labo/#cas-en-cours-2026) : la page des statistiques affiche déjà 2026, une édition en cours, et un calcul naïf annonce ×25,1 au lieu de ×30,6. Trois autres cas réels sont rejouables (2020 à part, détail de 2023 incohérent, nombre de sites manquant en 2009). Les 24 réussites réelles citées par les œuvres sont aussi relues à leur source ([`/labo/#sources`](https://nuitlucide.fr/labo/#sources)). Le visiteur accepte la correction ou laisse l'anomalie à vérifier, avec un motif obligatoire ; sa décision reste consultable dans le registre de la page et sur https://nuitlucide.fr/api/labo/decisions. Code : `src/labo/`, `www/labo/`, données `src/data/editions.json`, tests `test/portes/labo*.test.js`.

### All in sur l'expérience utilisateur (CGI)

La [machine à souvenirs](https://nuitlucide.fr/machine) est une machine à sous détournée en guide de visite, et le musée 3D a sa salle de jeu, derrière la salle de la machine : quatre machines à sous où l'on s'assoit et abaisse un levier, une table de blackjack tenue par un croupier automate qui tourne la tête, distribue et parle (sa mâchoire suit sa voix, toujours sous-titrée), et un poker Texas Hold'em contre trois automates qui bluffent. 49 références au casino sont recensées, chacune avec l'endroit où la voir. On mise un jeton gagné en réveillant des souvenirs avec la lampe, jamais avec de l'argent ; trois rouleaux (une époque, un domaine, un inventeur ou un collectif) s'arrêtent sur une œuvre du musée, et « Aller voir l'œuvre » y emmène le visiteur. Ici, la banque gagne toujours, mais elle fait gagner le visiteur : chaque tirage fait découvrir une réussite qu'il n'aurait pas cherchée. Raretés, jackpot légendaire, table des gains aux chances réelles, garantie d'une légendaire au 12ᵉ tirage, doublon remboursé et album de 40 cartes. Le croupier est remplacé par le guide-conservateur, une IA (`claude-haiku-5-5` par l'API Messages, qui consulte le musée par notre serveur MCP) : il commente chaque tirage, le relie aux souvenirs déjà réveillés et propose l'œuvre suivante ; un commentaire écrit à l'avance prend le relais s'il ne répond pas. Chaque tirage porte un numéro : un commentaire arrivé en retard n'écrase jamais celui du tirage suivant, et si les rouleaux se coincent, la machine se remet en état et rend le jeton. Tout se joue au clavier, le lecteur d'écran annonce le tirage, les rouleaux ne défilent pas en mouvement réduit, aucun flash, son coupé par défaut. Le tirage pondéré utilise `crypto.getRandomValues`. Code : `www/machine.js`, `www/jetons.js`, tests `test/musee/machine.test.js`.

### GreenSkill (Salvia Développement)

`greenskill/` contient deux skills d'IA. `greenskill-analyser` se déclenche sur « réduis la consommation de … » ou `/greenskill-analyser` : il repère 39 motifs gourmands (JS, HTML, C#, Java, Python), fait confirmer chaque cas en lisant le code, puis corrige. `greenskill-mesurer` mesure avant/après et rend le seuil de rentabilité des tokens dépensés. Les règles viennent des pièges mesurés sur le moteur 3D du musée (densité de pixels, `setPixelRatio` répété, compilation des shaders, lumières dynamiques) et sur le web. Appliqué aux exemples officiels de three.js, il a réduit le temps par image de 46 % sur un écran de densité 2 et de 71 % en densité 3, pour 83 857 tokens rentabilisés en 330 à 1 000 visites. Sur le jeu SYNTHBLAST, il a supprimé 245 allocations par image, mais pour un gain trop faible pour rembourser ses tokens, et nous le disons. Sur notre musée, la mesure a trouvé la vraie cause d'un coût de la lampe (des propriétés CSS héritées, réécrites à chaque image) : trois lignes de CSS divisent par deux le travail du fil principal quand la lampe bouge, pour une image identique au pixel près. Ce que pèse une visite, mesuré, et ce que la nuit a allégé : [nuitlucide.fr/sobriete](https://nuitlucide.fr/sobriete) (accueil 147 Ko, musée 3D 146 Ko avant d'entrer, 23 Ko à la deuxième visite). Détail et commandes : [greenskill/RESULTATS.md](greenskill/RESULTATS.md) ; tests : `npx vitest run test/recit`.
