---
name: greenskill-analyser
description: Détecte et corrige le code qui surconsomme (mémoire, CPU, GPU, réseau, disque, base de données) dans un projet web, Node, 3D (Three.js, WebGL), C#, Java ou Python, puis mesure le gain. À utiliser quand on demande « réduis la consommation de … », « rends ce code plus sobre », « code gourmand », « éco-conception », « optimise l'énergie ou les performances de … », « pourquoi cette page rame », ou avec la commande /greenskill-analyser [chemin]. Fonctionne sur un dépôt entier, un dossier, un fichier, ou seulement les fichiers modifiés avant un commit.
---

# GreenSkill : analyser et corriger le code gourmand

Ce skill applique un catalogue de motifs gourmands mesurés (`regles.md`) avec un détecteur sans dépendance (`scripts/detecter.mjs`), puis guide la correction et la preuve du gain. Le détecteur trouve des candidats ; c'est toi qui confirmes chaque cas en lisant le code, car un motif n'est coûteux que s'il s'exécute souvent.

## Quand tu es appelé

- `/greenskill-analyser` sans argument : tout le dépôt courant.
- `/greenskill-analyser <chemin>` ou « réduis la consommation de <fichier, dossier, fonction> » : seulement cette portion.
- Avant un commit : seulement les fichiers modifiés (`git diff --name-only HEAD`).

## Déroulé

1. **Délimite la portée** et annonce-la en une phrase.
2. **Lance le détecteur** (Node 18 ou plus) depuis la racine du projet :
   ```bash
   node <dossier-du-skill>/scripts/detecter.mjs <chemin> --json greenskill-rapport.json --md greenskill-rapport.md
   ```
   `--min-gravite haute` pour un premier passage rapide ; `--strict` rend le code de sortie 1 s'il reste un problème grave (utile en intégration continue).
   **Si la portion est un fichier ou un sous-dossier, analyse quand même tout le code source et filtre** : `detecter.mjs src www --seulement www/lampe.js`. Le détecteur a besoin des autres fichiers pour savoir qu'une fonction est appelée à chaque image depuis une boucle de rendu définie ailleurs ; seul, le fichier paraît anodin.
3. **Confirme chaque cas**, gravité haute d'abord. Ouvre le fichier à la ligne indiquée et réponds à deux questions :
   - combien de fois ce code s'exécute-t-il (une fois au démarrage, à chaque requête, à chaque image, à chaque élément d'une liste de quelle taille) ?
   - que coûte une exécution (allocation, accès réseau, disque, GPU) ?
   Classe le cas : **confirmé**, **faux positif** (ajoute `// greenskill-ignore : <raison>` sur la ligne, pour que le prochain passage le saute), ou **à mesurer** (doute sur la fréquence).
   Puis **classe les cas confirmés par fréquence × coût** et commence par le plus gros. Un correctif coûte des tokens : s'il retire quelques microsecondes d'un code peu exécuté (quelques allocations par image dans un jeu à dix entités, une boucle sur cinq éléments), signale-le sans le corriger, sauf demande explicite. Un même motif confirmé à de nombreux endroits se corrige en lot, puis le détecteur repasse pour vérifier.
4. **Cherche aussi ce que le détecteur ne voit pas** dans la portion demandée (voir « Au-delà du détecteur »).
5. **Mesure avant** ce qui est mesurable, avec le skill `greenskill-mesurer` s'il est installé, sinon avec la méthode « Mesure » de la règle dans `regles.md`. Une mesure sans protocole écrit ne vaut rien : note la commande, la machine et la date.
6. **Corrige** avec le correctif type de la règle (`regles.md`) :
   - la plus petite modification qui supprime le gaspillage ;
   - le comportement visible reste identique ;
   - les tests existants passent ; ajoute un test si la correction touche une logique ;
   - un commit par règle, pour que chaque gain soit attribuable.
7. **Mesure après**, dans les mêmes conditions, et calcule l'écart.
8. **Rends compte** avec le tableau ci-dessous.

## Rapport à rendre

| Fichier:ligne | Règle | Fréquence d'exécution | Correctif | Avant | Après | Gain |
|---|---|---|---|---|---|---|

Puis le bilan de l'intervention :
- **coût** : tokens d'entrée et de sortie dépensés pendant l'analyse et la correction (relevé d'usage de la session, ou champ `usage` des réponses de l'API) ;
- **gain** : ce que la correction économise par exécution (ms de CPU ou de GPU, octets, requêtes) et par jour au volume réel ;
- **seuil de rentabilité** : au bout de combien d'exécutions ou de visites l'économie dépasse le coût de l'intervention. `greenskill-mesurer` le calcule (`scripts/bilan.mjs`) et donne ses hypothèses.

Si un gain est trop faible pour être mesuré, dis-le plutôt que d'annoncer un chiffre.

## Au-delà du détecteur

Le détecteur lit des motifs ligne par ligne. En lisant la portion demandée, vérifie aussi :
- **3D** : nombre d'appels de dessin (fusionner les géométries, `InstancedMesh`), taille des textures (puissance de 2, 2048 px au plus sur mobile, compression KTX2), ombres temps réel (une seule lumière projette des ombres, ou ombres cuites), post-traitements plein écran, rendu à la demande quand rien ne bouge, Three.js chargé seulement après une action de l'utilisateur ;
- **web** : poids de la première page (viser moins de 200 Ko), polices (une famille variable, `woff2`, sous-ensemble), images à la taille affichée, compression gzip ou brotli et en-têtes de cache côté serveur, pagination des listes ;
- **serveur** : données lues une fois et gardées en mémoire, réponses mises en cache, travail fait à chaque requête qui pourrait l'être au démarrage ;
- **algorithmes** : boucles imbriquées sur de grandes collections (O(n²)), tri répété, recalcul d'une valeur qui ne change pas.

## Règles de conduite

- Ne corrige jamais un faux positif pour faire baisser le compteur : marque-le et explique pourquoi.
- Ne sacrifie ni l'accessibilité ni la lisibilité pour un gain non mesurable.
- Une correction qui change ce que voit l'utilisateur (qualité d'image plus basse, animation plus courte) se propose, elle ne s'impose pas.
- Garde les fichiers du skill à jour : une nouvelle règle va dans `regles.md` et `scripts/regles.mjs`, avec son test.

## Fichiers

- `regles.md` : le catalogue (exemple fautif, correctif, coût évité, mesure).
- `scripts/detecter.mjs` : le détecteur (JS, TS, HTML, C#, Java, Python, poids des médias).
- `scripts/regles.mjs` : les motifs de détection.
- `scripts/source.mjs` : la lecture du code (chaînes et commentaires masqués, blocs, contextes).
