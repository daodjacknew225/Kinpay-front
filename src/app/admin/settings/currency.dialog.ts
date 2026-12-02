import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CURRENCY_CODE_PATTERN } from '../../domain';
import type { CurrencyDto, UpdateCurrencyInput } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { DialogShellComponent } from '../../shared/ui/dialog-shell.component';

export type CurrencyDialogData = { mode: 'create' } | { mode: 'edit'; currency: CurrencyDto };

/**
 * Ajouter une devise (code ISO, nom, symbole) ou modifier son nom, son symbole et son état (D25).
 * En modification, l'ancienne valeur s'affiche sous chaque champ changé. Se ferme avec le message de succès.
 */
@Component({
  selector: 'kp-currency-dialog',
  imports: [ReactiveFormsModule, SpinnerComponent, DialogShellComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="dialog-form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <kp-dialog-shell
        titleId="currency-title"
        [title]="current ? 'Modifier la devise ' + current.code : 'Ajouter une devise'"
        [subtitle]="
          current
            ? 'Le code ne change pas. Le nom, le symbole et l’état restent modifiables.'
            : 'La devise est créée active, avec sa grille de frais et ses plafonds KYC à définir. Elle n’a pas de taux de change. Une devise ne peut pas être supprimée, seulement désactivée.'
        "
        icon="currency"
      >
        @if (error()) {
          <p class="alert alert--error" role="alert">{{ error() }}</p>
        }

        @if (!current) {
          <div class="field">
            <label for="cur-code" class="field__label">Code ISO</label>
            <input
              id="cur-code"
              class="input"
              formControlName="code"
              maxlength="3"
              autocomplete="off"
              aria-describedby="cur-code-hint"
              cdkFocusInitial
              (input)="upperCode()"
            />
            <span class="field__hint" id="cur-code-hint"
              >3 lettres, par exemple EUR. Il ne pourra plus être modifié.</span
            >
          </div>
        }
        <div class="dialog-row">
          <div class="field dialog-row__wide">
            <label for="cur-name" class="field__label">Nom</label>
            <input
              id="cur-name"
              class="input"
              formControlName="name"
              autocomplete="off"
              [attr.aria-describedby]="nameBefore() ? 'cur-name-before' : null"
            />
            @if (nameBefore(); as before) {
              <span class="field__hint" id="cur-name-before">Avant : {{ before }}</span>
            }
          </div>
          <div class="field">
            <label for="cur-symbol" class="field__label">Symbole</label>
            <input
              id="cur-symbol"
              class="input"
              formControlName="symbol"
              maxlength="5"
              autocomplete="off"
              [attr.aria-describedby]="symbolBefore() ? 'cur-symbol-before' : null"
            />
            @if (symbolBefore(); as before) {
              <span class="field__hint" id="cur-symbol-before">Avant : {{ before }}</span>
            }
          </div>
        </div>
        @if (current && !current.isDefault) {
          <label class="dialog-switch">
            <input type="checkbox" class="checkbox" formControlName="isActive" />
            <span>
              <strong>Devise active</strong>
              <small>Visible dans la grille de frais et les plafonds KYC.</small>
            </span>
          </label>
          @if (deactivating()) {
            <p class="alert alert--info">
              Désactivée, la devise disparaît de la grille de frais et des plafonds ; ses valeurs
              sont conservées et reviennent si vous la réactivez.
            </p>
          }
        }
        @if (current?.isDefault) {
          <p class="field__hint">Devise par défaut : elle reste toujours active.</p>
        }

        <ng-container ngProjectAs="[dialogFooter]">
          <button type="button" class="btn btn--secondary" (click)="ref.close()">Annuler</button>
          <button
            type="submit"
            class="btn btn--primary"
            [disabled]="submitting()"
            [attr.aria-busy]="submitting() || null"
          >
            @if (submitting()) {
              <kp-spinner />
            }
            {{ submitting() ? 'Enregistrement…' : current ? 'Enregistrer' : 'Ajouter la devise' }}
          </button>
        </ng-container>
      </kp-dialog-shell>
    </form>
  `,
})
export class CurrencyDialog {
  readonly ref = inject<DialogRef<string>>(DialogRef);
  private readonly data = inject<CurrencyDialogData>(DIALOG_DATA);
  private readonly api = inject(AdminApi);

  readonly current = this.data.mode === 'edit' ? this.data.currency : null;

  readonly form = inject(NonNullableFormBuilder).group({
    code: [
      '',
      this.current ? [] : [Validators.required, Validators.pattern(CURRENCY_CODE_PATTERN)],
    ],
    name: [this.current?.name ?? '', [Validators.required, Validators.minLength(2)]],
    symbol: [this.current?.symbol ?? '', Validators.required],
    isActive: [this.current?.isActive ?? true],
  });
  private readonly value = signal(this.form.getRawValue());
  readonly nameBefore = computed(() =>
    this.current && this.value().name.trim() !== this.current.name ? this.current.name : null,
  );
  readonly symbolBefore = computed(() =>
    this.current && this.value().symbol.trim() !== this.current.symbol ? this.current.symbol : null,
  );
  readonly deactivating = computed(() => !!this.current?.isActive && !this.value().isActive);

  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);

  constructor() {
    this.form.valueChanges.subscribe(() => this.value.set(this.form.getRawValue()));
  }

  upperCode(): void {
    const control = this.form.controls.code;
    const upper = control.value.toUpperCase().replace(/[^A-Z]/g, '');
    if (upper !== control.value) control.setValue(upper);
  }

  async submit(): Promise<void> {
    const v = this.form.getRawValue();
    if (this.form.invalid) {
      this.error.set(
        this.form.controls.code.invalid
          ? 'Le code doit contenir 3 lettres, par exemple EUR.'
          : 'Renseignez le nom (2 caractères au moins) et le symbole.',
      );
      return;
    }
    const name = v.name.trim();
    const symbol = v.symbol.trim();
    this.submitting.set(true);
    this.error.set(null);
    try {
      if (!this.current) {
        await this.api.createCurrency({ code: v.code, name, symbol });
        this.ref.close(`Devise ${v.code} ajoutée. Ses frais et plafonds sont à définir.`);
        return;
      }
      const input: UpdateCurrencyInput = {};
      if (name !== this.current.name) input.name = name;
      if (symbol !== this.current.symbol) input.symbol = symbol;
      if (!this.current.isDefault && v.isActive !== this.current.isActive)
        input.isActive = v.isActive;
      if (Object.keys(input).length === 0) {
        this.error.set('Aucune modification à enregistrer.');
        return;
      }
      await this.api.updateCurrency(this.current.code, input);
      this.ref.close(
        input.isActive === false
          ? `Devise ${this.current.code} désactivée.`
          : input.isActive === true
            ? `Devise ${this.current.code} réactivée.`
            : `Devise ${this.current.code} modifiée.`,
      );
    } catch (err) {
      this.error.set(toApiError(err).message);
    } finally {
      this.submitting.set(false);
    }
  }
}
