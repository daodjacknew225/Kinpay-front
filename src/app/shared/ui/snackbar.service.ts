import { Injectable, signal } from '@angular/core';

export type SnackbarKind = 'success' | 'error' | 'info';

export interface Snackbar {
  id: number;
  text: string;
  kind: SnackbarKind;
}

/** Durée d'affichage d'un message de réussite. */
export const SNACKBAR_DURATION_MS = 2000;
/** Durée d'affichage d'une erreur : un peu plus longue, pour laisser le temps de la lire. */
export const SNACKBAR_ERROR_DURATION_MS = 4000;
/** Alerte qui demande une action (ex. e-mail non parti, D37) : le temps de la lire en entier. */
export const SNACKBAR_ALERT_DURATION_MS = 9000;

/**
 * Message bref affiché en bas de l'écran après une opération (snackbar), puis effacé.
 * Un nouveau message remplace le précédent.
 */
@Injectable({ providedIn: 'root' })
export class SnackbarService {
  private readonly state = signal<Snackbar | null>(null);
  readonly current = this.state.asReadonly();
  private nextId = 1;
  private timer: ReturnType<typeof setTimeout> | undefined;

  show(text: string, kind: SnackbarKind = 'success', durationMs = SNACKBAR_DURATION_MS): void {
    clearTimeout(this.timer);
    const id = this.nextId++;
    this.state.set({ id, text, kind });
    this.timer = setTimeout(() => {
      if (this.state()?.id === id) this.state.set(null);
    }, durationMs);
  }

  success(text: string): void {
    this.show(text, 'success');
  }

  error(text: string): void {
    this.show(text, 'error', SNACKBAR_ERROR_DURATION_MS);
  }

  /** Action faite, mais quelque chose reste à faire : affichée plus longtemps qu'une erreur. */
  alert(text: string): void {
    this.show(text, 'error', SNACKBAR_ALERT_DURATION_MS);
  }

  dismiss(): void {
    clearTimeout(this.timer);
    this.state.set(null);
  }
}
