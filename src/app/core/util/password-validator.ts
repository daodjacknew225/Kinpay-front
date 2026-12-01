import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { PASSWORD_HINT, passwordProblem } from '../../domain';

/** Même politique que l'API (fonction partagée) : 4 caractères minimum, une lettre, un chiffre. */
export const passwordPolicy: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value: unknown = control.value;
  if (typeof value !== 'string' || value === '') return null;
  const problem = passwordProblem(value);
  return problem ? { password: problem } : null;
};

/** Confirmation identique au champ `field` du même groupe. */
export function matchesField(field: string): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const other = control.parent?.get(field)?.value as unknown;
    return control.value && control.value !== other
      ? { mismatch: 'Les deux mots de passe ne correspondent pas.' }
      : null;
  };
}

export { PASSWORD_HINT };
