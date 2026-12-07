import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { ACTIVATION_CODE_LENGTH, PIN_HINT, normalizePhone, pinProblem } from '../../domain';

/** Nouveau code PIN : même règle que l'API (fonction partagée, D43). */
export const newPinPolicy: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value: unknown = control.value;
  if (typeof value !== 'string' || value === '') return null;
  const problem = pinProblem(value);
  return problem ? { pin: problem } : null;
};

/** Confirmation identique au code PIN du champ `field` du même groupe. */
export function matchesPin(field: string): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const other = control.parent?.get(field)?.value as unknown;
    return control.value && control.value !== other
      ? { mismatch: 'Les deux codes PIN ne correspondent pas.' }
      : null;
  };
}

/** Numéro congolais : 9 chiffres après +243, commençant par 8 ou 9 (saisie libre acceptée). */
export const congoPhone: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value: unknown = control.value;
  if (typeof value !== 'string' || value.trim() === '') return null;
  return /^\+243[89]\d{8}$/.test(normalizePhone(value))
    ? null
    : { phone: 'Numéro invalide : par exemple 081 234 5678 ou +243 81 234 5678.' };
};

/** Code d'activation : 8 chiffres, espaces et tirets ignorés. */
export const activationCode: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value: unknown = control.value;
  if (typeof value !== 'string' || value.trim() === '') return null;
  return new RegExp(`^\\d{${ACTIVATION_CODE_LENGTH}}$`).test(value.replace(/[\s-]/g, ''))
    ? null
    : { code: `Le code d’activation compte ${ACTIVATION_CODE_LENGTH} chiffres.` };
};

export { PIN_HINT };
