---
name: greenskill-mesurer
description: Prouve le gain d'une optimisation de sobriété par une mesure avant/après reproductible (temps CPU de tous les processus du navigateur, images par seconde, temps d'image, octets et requêtes au chargement, mémoire), puis calcule le bilan entre les tokens dépensés par l'assistant et l'énergie économisée. À utiliser après greenskill-analyser, ou quand on demande « mesure la consommation de cette page », « combien on a gagné », « est-ce que ça valait les tokens », ou avec /greenskill-mesurer <url>.
---

# GreenSkill : mesurer le gain et le comparer aux tokens dépensés

Une optimisation sans mesure n'est qu'une opinion. Ce skill mesure une page avant et après une correction, dans les mêmes conditions, puis compare l'énergie économisée à celle des tokens dépensés pour l'obtenir.

## Mesurer une page (avant, puis après)

Il faut Node 22 ou plus et un Chrome, Chromium ou Edge installé (sinon `CHROME_PATH=<chemin>`). Aucune dépendance à installer.

```bash
node <dossier-du-skill>/scripts/mesurer.mjs <url> --duree 10 --repetitions 3 --json avant.json
```

Options utiles :
- `--dpr 3` : émule un écran de téléphone haute densité (c'est là que la résolution non plafonnée coûte le plus) ;
- `--cliquer "#entrer"` : clique sur un élément avant d'observer (une scène 3D qui démarre au clic) ;
- `--script "<expression>"` : exécute une expression JavaScript avant d'observer (par exemple `document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' }))` pour lancer une partie) ;
- `--largeur 390 --hauteur 844` : taille d'écran de téléphone ;
- `--sans-limite` : coupe la synchronisation verticale. La page dessine alors aussi vite qu'elle peut, et `tempsImageMoyenMs` devient le vrai coût d'une image, travail du GPU compris. C'est la mesure à préférer pour une scène 3D : limitée à 60 images/s, une page plus sobre affiche souvent les mêmes 60 images/s, et le CPU seul ne voit pas le travail de la carte graphique.

Le script ouvre la page sans interface, attend la fin du chargement, puis observe `duree` secondes :

| Indicateur | Ce qu'il dit |
|---|---|
| `cpuPourcent` | Temps CPU de **tous** les processus du navigateur (rendu, GPU, réseau) par seconde observée, en % d'un cœur. Le meilleur indicateur de l'énergie dépensée chez le visiteur. |
| `imagesParSeconde`, `tempsImageMoyenMs`, `tempsImageP95Ms`, `imagesLongues` | Fluidité : une image de plus de 50 ms se voit. |
| `chargementKo`, `requetes` | Poids et nombre de requêtes au chargement, cache désactivé. |
| `tasMo` | Mémoire JavaScript utilisée. |
| `miseEnPageMsParSeconde`, `misesEnPageParSeconde`, `stylesMsParSeconde`, `scriptMsParSeconde`, `tachesMsParSeconde` | Travail du fil principal pendant la fenêtre : mises en page forcées, recalcul des styles, script. C'est ici qu'apparaît une lecture de dimensions après une écriture de style (règle `mise-en-page-rendu`). |

Règles pour une mesure honnête :
1. Même machine, même navigateur, même url, même taille d'écran avant et après.
2. Au moins 3 répétitions : le script rend la médiane.
3. Rien d'autre de lourd ne tourne pendant la mesure. Si la machine est partagée (compilations, tests, autres onglets), sers les deux versions côte à côte (`page.html` et `page-avant.html`) et **alterne** avant, après, avant, après dans le même navigateur : la charge parasite pèse alors autant sur les deux. Vérifie aussi qu'un réglage témoin, où la correction ne change rien (densité 1 pour un plafond de densité), ne montre pas d'écart.
4. Note la date, la machine et la commande exacte dans le rapport.
5. Mesure sur un serveur local pour un gain de calcul (pas de bruit réseau), sur l'URL publique pour un gain de poids.

Pour du code serveur ou un script, mesure avec `performance.now()` autour de la portion corrigée (au moins 1 000 itérations, médiane de 5 passages) et `process.cpuUsage()`.

## Faire le bilan tokens contre gain

Relève les tokens de l'intervention (analyse et correction) dans le relevé d'usage de la session, ou dans le champ `usage` des réponses de l'API. Écris un fichier :

```json
{
  "tokens": { "entree": 180000, "sortie": 12000, "cacheLecture": 900000 },
  "gainParExecution": { "cpuSecondes": 1.2, "ko": 0, "requetes": 0 },
  "executionsParJour": 500
}
```

`gainParExecution` vient des mesures : par exemple, pour une visite de 60 s, `(cpuPourcent avant − cpuPourcent après) / 100 × 60` secondes de CPU.

```bash
node <dossier-du-skill>/scripts/bilan.mjs < intervention.json
```

Le script rend le coût en Wh, le gain en Wh par exécution, le **seuil de rentabilité** (nombre d'exécutions ou de visites pour rembourser les tokens), le nombre de jours au volume donné et le gain annuel. Ses facteurs d'énergie (`HYPOTHESES`) sont des ordres de grandeur publics et modifiables : présente-les avec le résultat, et donne une fourchette plutôt qu'un chiffre unique quand l'incertitude est grande.

## Rendre compte

Pour chaque correction : la mesure avant, la mesure après, l'écart en valeur et en pourcentage, la commande. Puis la phrase de bilan (`enPhrase`) : « N tokens (X Wh) amortis après Y visites, soit Z jours ». Si l'écart est dans le bruit de mesure, dis-le.

## Fichiers

- `scripts/mesurer.mjs` : mesure d'une page par le protocole DevTools.
- `scripts/bilan.mjs` : bilan tokens contre gain, avec ses hypothèses.
