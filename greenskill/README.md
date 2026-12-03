# GreenSkill

Deux skills qui apprennent à un assistant de code à repérer, corriger et chiffrer le code qui consomme trop : mémoire, CPU, GPU, réseau, disque.

| Skill | Rôle | Se déclenche sur |
|---|---|---|
| [`greenskill-analyser`](skills/greenskill-analyser/SKILL.md) | Détecte les motifs gourmands, fait confirmer chaque cas, corrige avec un correctif type | « réduis la consommation de … », « code gourmand », `/greenskill-analyser [chemin]` |
| [`greenskill-mesurer`](skills/greenskill-mesurer/SKILL.md) | Mesure avant/après (CPU, images par seconde, octets, requêtes) et calcule le bilan tokens contre gain | « mesure la consommation », « est-ce que ça valait les tokens », `/greenskill-mesurer <url>` |

Les règles viennent de pièges mesurés sur une scène 3D temps réel et sur un site web : allocations dans la boucle de rendu, résolution redéfinie ou non plafonnée, relectures du GPU, lumières dynamiques en trop, rendu qui tourne hors écran, poids des images, requêtes en boucle, lectures de fichiers synchrones dans les routes… Le catalogue complet est dans [`regles.md`](skills/greenskill-analyser/regles.md) : 37 règles, chacune avec un exemple fautif, son correctif, le coût évité et la façon de mesurer le gain. Langages : JavaScript et TypeScript (navigateur et Node), HTML, C#, Java, Python.

## Installer et utiliser

1. Copier `skills/greenskill-analyser` et `skills/greenskill-mesurer` dans le dossier de skills du projet (`.claude/skills/` pour l'assistant qui lit ce format).
2. Demander « réduis la consommation de src/ » ou taper `/greenskill-analyser src`.
3. L'assistant lance le détecteur, confirme chaque cas en lisant le code, corrige et teste.
4. `/greenskill-mesurer http://localhost:3000` avant et après : il rend l'écart et le seuil de rentabilité des tokens dépensés.

Le détecteur se lance aussi seul, sans assistant ni dépendance (Node 18 ou plus) :

```bash
node greenskill/skills/greenskill-analyser/scripts/detecter.mjs src www --md rapport.md --json rapport.json
```

`--strict` rend le code de sortie 1 s'il reste un problème de gravité haute : de quoi l'ajouter à une intégration continue.

## Résultats

Le skill a été passé sur ce dépôt et sur des projets open source, avec mesures avant/après et bilan des tokens : voir [`RESULTATS.md`](RESULTATS.md).

## Tests

```bash
npx vitest run test/recit
```

Chaque règle a ses cas positifs et négatifs ; les exemples de code fautif restent des chaînes dans les tests, aucun fichier gourmand n'entre dans le dépôt.
