import type { CanDeactivateFn } from '@angular/router';

/** Page qui signale des modifications non enregistrées. */
export interface HasUnsavedChanges {
  dirty(): boolean;
}

/** Quitter une page avec des modifications non enregistrées demande une confirmation. */
export const leaveWithUnsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = (page) =>
  !page.dirty() ||
  window.confirm('Des modifications ne sont pas enregistrées. Quitter la page quand même ?');
