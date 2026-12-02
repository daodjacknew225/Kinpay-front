import type { NavigationError } from '@angular/router';

const LAST_RELOAD_KEY = 'kp-stale-chunk-reload';
/** Pas plus d'un rechargement automatique toutes les 30 s (évite une boucle si le serveur est en panne). */
const MIN_INTERVAL_MS = 30_000;

/**
 * Vrai si l'erreur vient d'un fichier de page introuvable : cela arrive quand un onglet ouvert avant
 * un déploiement demande un morceau de l'ancienne version, supprimé du serveur depuis.
 */
export function isStaleChunkError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk/i.test(
    message,
  );
}

/**
 * Gestionnaire d'erreur de navigation : recharge la page sur l'adresse demandée pour récupérer
 * la nouvelle version de l'application, au lieu de laisser un écran blanc.
 */
export function reloadOnStaleChunk(
  event: Pick<NavigationError, 'error' | 'url'>,
  reload: (url: string) => void = (url) => window.location.assign(url),
  now: number = Date.now(),
): boolean {
  if (!isStaleChunkError(event.error)) return false;
  try {
    const last = Number(sessionStorage.getItem(LAST_RELOAD_KEY) ?? 0);
    if (now - last < MIN_INTERVAL_MS) return false;
    sessionStorage.setItem(LAST_RELOAD_KEY, String(now));
  } catch {
    // Stockage indisponible (navigation privée) : on recharge quand même.
  }
  reload(event.url);
  return true;
}
