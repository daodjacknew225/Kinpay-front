import { defineConfig } from 'vitest/config';

/**
 * Réglages Vitest repris par le builder Angular (angular.json, option runnerConfig).
 * - Délai par test porté à 20 s : les serveurs de GitHub Actions sont plus lents qu'un poste
 *   de développement, et le premier test de chaque fichier compile ses composants.
 * - Les rapporteurs se passent en ligne de commande (le builder ignore ceux d'ici) : voir le
 *   workflow CI, qui ajoute « github-actions » pour publier chaque échec en annotation.
 */
export default defineConfig({
  test: {
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
