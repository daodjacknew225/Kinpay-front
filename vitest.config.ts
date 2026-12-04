import { availableParallelism } from 'node:os';
import { defineConfig } from 'vitest/config';

/**
 * Réglages Vitest repris par le builder Angular (angular.json, option runnerConfig).
 * - Délai par test porté à 20 s : les serveurs de GitHub Actions sont plus lents qu'un poste
 *   de développement, et le premier test de chaque fichier compile ses composants.
 * - Fils d'exécution (threads) plutôt que processus, et pas plus de la moitié des cœurs : sur une
 *   machine chargée, Vitest n'arrivait pas à démarrer tous ses processus dans le délai fixe de
 *   60 s et échouait (« Unhandled Errors ») alors que tous les tests passaient.
 * - Les rapporteurs se passent en ligne de commande (le builder ignore ceux d'ici) : voir le
 *   workflow CI, qui ajoute « github-actions » pour publier chaque échec en annotation.
 */
export default defineConfig({
  test: {
    testTimeout: 20_000,
    hookTimeout: 20_000,
    pool: 'threads',
    maxWorkers: Math.max(1, Math.floor(availableParallelism() / 2)),
  },
});
