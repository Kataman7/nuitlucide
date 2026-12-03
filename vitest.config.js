import { defineConfig } from 'vitest/config';

// Pas de seuil de couverture ici : le CI Toyota lance `npm test` avec cette
// config, et un seuil raté y ferait échouer les tests. Les seuils sont
// vérifiés avant chaque push par test/outils/garde-fou.mjs.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      // Même périmètre que SonarCloud : tout le code exécutable hors tests, front
      // (www/), skills GreenSkill (greenskill/) et code de l'edge (edge/) compris.
      // Un fichier absent du rapport compte comme non couvert.
      include: ['src/**/*.js', 'www/**/*.js', 'greenskill/**/*.{js,mjs}', 'edge/**/*.{js,mjs}'],
      // Copies construites pour l'edge (edge/construire.js) : pas du code à nous.
      exclude: ['edge/dist/**', 'edge/.wrangler/**'],
    },
  },
});
