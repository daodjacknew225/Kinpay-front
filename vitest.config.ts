import { defineConfig } from 'vitest/config';

/**
 * Réglages Vitest repris par le builder Angular (angular.json, option runnerConfig).
 * - Délai par test porté à 20 s : les serveurs de GitHub Actions sont plus lents qu'un poste
 *   de développement, et le premier test de chaque fichier compile ses composants.
 * - En CI, le rapporteur « github-actions » publie chaque échec en annotation (lisible sans
 *   accès aux journaux).
 */
export default defineConfig({
  test: {
    testTimeout: 20_000,
    hookTimeout: 20_000,
    reporters: process.env['GITHUB_ACTIONS'] ? ['default', 'github-actions'] : ['default'],
  },
});
