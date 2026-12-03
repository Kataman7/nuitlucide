# Résultats

Mesures du 3 décembre 2026 sur un PC Windows 11 à carte graphique intégrée (Intel Iris Xe), Chrome sans interface, avec les scripts du skill `greenskill-mesurer`. Chaque mesure alterne la version d'origine et la version corrigée (5 tours) pour que la charge de la machine pèse autant des deux côtés ; les chiffres sont des médianes.

## 1. three.js, exemples officiels (licence MIT)

Dépôt [mrdoob/three.js](https://github.com/mrdoob/three.js), commit `0e50319`, 619 pages d'exemples.

| Règle | Cas détectés |
|---|---|
| `pixel-ratio-non-plafonne` | 588 |
| `rendu-hors-ecran` | 565 (pages plein écran : gain faible) |
| `verification-shaders` | 363 (exemples pédagogiques : faux positif de contexte) |
| autres | 205 |

Correction de l'exemple Littlest Tokyo (`webgl_animation_keyframes.html`) : densité plafonnée à 1,5 et boucle suspendue hors écran. Coût de l'intervention : **83 857 tokens**.

| Fenêtre 1 280 × 720, sans limite d'images | Avant | Après | Écart |
|---|---|---|---|
| Densité 1 (témoin : la correction ne change rien) | 5,0 ms/image | 4,7 ms/image | bruit |
| Densité 2 | 14,8 ms/image | 8,0 ms/image | **−46 %** |
| Densité 3 | 25,0 ms/image | 7,3 ms/image | **−71 %** |

Limité à 60 images/s en densité 3 : 32,4 → 60 images/s, 95ᵉ centile 49,9 → 16,8 ms, images de plus de 50 ms en 10 s : 9 → 0.

La même correction, appliquée en lot puis vérifiée par le détecteur : 586 pages corrigées sur 588, cas de gravité haute 694 → 108.

## 2. SYNTHBLAST, jeu three.js (licence Apache-2.0)

Dépôt [brianrisk/SYNTHBLAST-threejs-game](https://github.com/brianrisk/SYNTHBLAST-threejs-game). 31 cas signalés, dont 30 allocations dans des méthodes `update()` appelées à chaque image depuis la boucle de rendu : 20 confirmés et corrigés, 10 faux positifs marqués (code exécuté une fois par niveau ou par tir). Coût de l'intervention : **129 299 tokens**.

Banc d'essai du chemin critique (lignes d'origine et corrigées rejouées avec three.js, Node 24, 100 000 images, partie typique de 200 comètes, 10 ennemis, 1 drone, 1 héros) :

| Par image | Avant | Après |
|---|---|---|
| Objets alloués | 245 | 0 |
| Temps CPU des lignes concernées | 7,81 µs | 3,74 µs (−52 %) |
| Passages du ramasse-miettes pour 100 000 images | 100 | 0 |

Le gain est réel mais faible (4 µs sur 16 700 µs par image) : il lisse le jeu, mais ne rembourse pas les tokens dépensés.

## 3. Nuit Lucide (ce dépôt)

50 fichiers de `src/` et `www/` (moteur 3D compris), 26 signalements. Après lecture du code par le skill (**96 101 tokens**) :

- les 7 cas graves du moteur 3D sont des faux positifs : la passe d'anticrénelage est créée une seule fois (`aa ??= …`), et le régulateur de densité ne change la résolution qu'avec hystérésis, au plus toutes les 3 à 10 s ;
- un cas est confirmé : la lampe de la visite sans 3D (`www/lampe.js`), qui tourne à chaque image tant qu'elle bouge, écrit sa position en CSS puis relit la géométrie des œuvres.

Le premier correctif (lire avant d'écrire) a été **mesuré sans effet** : 17 mises en page par seconde avant comme après, car la position ne touche que la peinture. La mesure a montré où partait vraiment le temps : le recalcul des styles. `--lx` et `--ly`, non déclarées, s'héritent, et chaque image refait le style de toute la page. Correctif : trois lignes de CSS (`@property … inherits: false`, et un héritage explicite pour les deux calques qui lisent la position). D'où la règle `variable-css-animee`.

| `/visite`, lampe en mouvement, 5 tours alternés de 6 s | Avant | Après |
|---|---|---|
| Recalcul des styles | 354 ms/s | **66 ms/s (−81 %)** |
| Travail total du fil principal | 621 ms/s | **313 ms/s (−50 %)** |
| Image (accueil et visite, lampe au même endroit) | référence | identique (SSIM 1,000) |

## 4. Bilan tokens contre gain

Calculé par `greenskill-mesurer/scripts/bilan.mjs`. Hypothèses : 1 Wh pour 1 000 tokens produits, 0,25 Wh pour 1 000 tokens lus, 0,025 Wh pour 1 000 tokens relus en cache ; 4 W par seconde de rendu économisée. La répartition des tokens n'étant pas connue, deux hypothèses encadrent le coût.

| Intervention | Tokens | Coût | Gain | Rentable après |
|---|---|---|---|---|
| three.js, Littlest Tokyo (visite de 60 s en densité 2) | 83 857 | 9 à 27 Wh | 0,027 Wh par visite | 332 à 1 002 visites |
| SYNTHBLAST (partie de 10 min) | 129 299 | 14 à 42 Wh | 0,00016 Wh par partie | 85 380 à 258 122 parties |
| Nuit Lucide, lampe (visite d'une minute, lampe en mouvement) | 96 101 et plus | 10 à 31 Wh | 0,021 Wh par visite | 502 à 1 518 visites |

D'où la consigne inscrite dans le skill : classer les cas confirmés par fréquence × coût avant de dépenser des tokens à les corriger.

## 5. Déclenchement

Skill installé dans le dossier de skills du projet, l'assistant reçoit seulement la phrase « Réduis la consommation de www/lampe.js. » (sans nommer le skill) : il invoque `greenskill-analyser` de lui-même (71 382 tokens, diagnostic sans modification). L'essai a révélé une limite : lancé sur ce seul fichier, le détecteur ne voyait pas que la lampe tourne à chaque image, car sa boucle est planifiée depuis un autre fichier. D'où l'option `--seulement` : tout le code est lu pour le contexte, seule la portion demandée est rapportée (0 cas sur le fichier seul, 4 avec `src www --seulement www/lampe.js`).

## 6. Repasse sur le code de la soirée (3 décembre, 21h50)

Le musée a grandi pendant la nuit : moteur 3D, service en Europe (`edge/`), machine à souvenirs, serveur MCP à six outils. Commande : `node greenskill/skills/greenskill-analyser/scripts/detecter.mjs src www edge`. 81 fichiers, 69 signalements : 15 graves, 27 moyens, 27 faibles. Chaque grave a été relu dans son contexte.

| Signalement | Fréquence réelle | Verdict |
|---|---|---|
| `edge/construire.js`, `edge/medias.js` : lectures de fichiers synchrones (5) | une fois, à la construction ou à l'envoi des médias | faux positif : outils en ligne de commande |
| `www/musee/moteur/moteur.js:51-67` : allocations et ressources GPU (5) | une fois, à la création de la passe d'anticrénelage | faux positif : la fonction n'est pas appelée par la boucle de rendu |
| `moteur.js:129` et `:215` : `setPixelRatio` | au redimensionnement, ou quand le régulateur change de palier (au plus une fois par seconde, et seulement si la valeur change) | faux positif : la règle vise l'appel à chaque image, déjà évité |
| `edge/site.js:174` : lecture d'un fichier statique dans une boucle | un ou deux essais par requête, filtrés par la liste écrite au build | borné, déjà optimisé |
| `edge/site.js:210` : appel d'instance dans une boucle | à l'ouverture d'un salon partagé, 4 instances au plus | borné, rare |
| `src/mcp/stockage.js:22` : `readFileSync` à chaque lecture du stockage | à chaque requête du compteur et des parcours | confirmé, mais quelques kilo-octets lus et analysés : gain inférieur à la milliseconde, signalé sans correction |

Parmi les moyens, une piste réelle : 4 photographies d'œuvres de plus de 200 Ko (`www/assets/oeuvres/`). `moteur.js:302`, une minuterie sans arrêt, n'existe qu'avec `?perf=1` et se tait quand l'onglet est caché (faux positif). Les trois `variable-css-animee` de la lampe et de la planche sont déjà neutralisés par `@property … inherits: false` (§ 3). Bilan : le code écrit cette nuit suit déjà les règles du skill ; aucune correction ne rembourserait ses tokens.

## 7. Le casino et la station en orbite (4 décembre, 1h)

Deux ailes arrivées après minuit : la salle de jeu 3D (`www/musee/casino/`, machines, blackjack, poker) et la station en orbite avec sa baie sur la Terre (`www/musee/monde/`). Le détecteur lit tout le code pour le contexte et ne rapporte que ces dossiers : `detecter.mjs src www edge --seulement www/musee/casino`, puis `--seulement www/musee/monde`. Aucun signalement grave, quatre moyens.

| Signalement | Fréquence réelle | Verdict |
|---|---|---|
| `casino/regles/blackjack.js:68` : copie de l'état par `JSON.parse(JSON.stringify())` | une fois par action du joueur (tirer, rester, doubler), sur un état de quelques centaines d'octets | confirmé mais négligeable : signalé sans correction |
| `monde/souvenir.js:132` : écouteur posé dans une fonction appelée plusieurs fois | une fois par bouton créé, à l'ouverture de la borne | faux positif : chaque bouton a le sien, rien ne s'accumule |
| `monde/textures/terre-jour.webp` (233 Ko) et `terre-masques.webp` (339 Ko) | chargées une fois, à l'entrée dans la station | à garder : 2 048 × 1 024, la taille plafond conseillée par le skill pour une texture plein écran ; on y voit la Terre de près |

Bilan : les deux ailes de la nuit suivent les règles du skill dès leur écriture.
