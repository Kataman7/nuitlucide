# Nuit Lucide

**Le musée des réussites de l'Humanité, de 2006 à 2046.** La nuit, les souvenirs du futur dorment dans le noir : ta lampe les réveille.

Projet de l'équipe **LUCIA CAMINOS** (ESIEA Paris) pour la Nuit de l'Info 2026, la 20ᵉ édition.

- Site : https://nuitlucide.fr
- Sujet : « Votre musée des réussites de l'Humanité »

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
| `src/` | Serveur : routes, données, rendu texte, serveur MCP |
| `www/` | Site : pages, styles, scripts du navigateur |
| `test/` | Tests (Vitest) |
| `deploy/` | Mise en ligne automatique sur le serveur |
