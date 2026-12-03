import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  CURRENCY_KINDS,
  CURRENCY_KIND_CODE_PATTERNS,
  CURRENCY_KIND_LABELS,
  CURRENCY_LOGO_MAX_BYTES,
  CURRENCY_LOGO_TYPES,
  DEFAULT_CURRENCY_DECIMALS,
  MAX_CURRENCY_DECIMALS,
} from '../../domain';
import type { CurrencyDto, CurrencyKind, UpdateCurrencyInput } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { CurrencyLogoComponent } from '../../shared/ui/currency-logo.component';
import { DialogShellComponent } from '../../shared/ui/dialog-shell.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';

export type CurrencyDialogData =
  { mode: 'create'; kind: CurrencyKind } | { mode: 'edit'; currency: CurrencyDto };

const CODE_HINTS: Record<CurrencyKind, string> = {
  FIAT: '3 lettres (code ISO), par exemple EUR.',
  CRYPTO: '2 à 10 lettres ou chiffres, par exemple BTC ou USDT.',
};
const CODE_ERRORS: Record<CurrencyKind, string> = {
  FIAT: 'Le code doit contenir 3 lettres, par exemple EUR.',
  CRYPTO: 'Le code doit contenir 2 à 10 lettres ou chiffres, par exemple USDT.',
};
const LOGO_ACCEPT = CURRENCY_LOGO_TYPES.join(',');

/**
 * Ajouter une monnaie ou une crypto (type, code, nom, symbole, décimales, logo), ou modifier
 * son nom, son symbole et son logo (D25, D31). Type, code et décimales ne changent plus après
 * la création. Se ferme avec le message de succès.
 */
@Component({
  selector: 'kp-currency-dialog',
  imports: [ReactiveFormsModule, SpinnerComponent, DialogShellComponent, CurrencyLogoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="dialog-form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <kp-dialog-shell
        titleId="currency-title"
        [title]="
          current
            ? 'Modifier ' + current.code
            : kind() === 'CRYPTO'
              ? 'Ajouter une cryptomonnaie'
              : 'Ajouter une monnaie'
        "
        [subtitle]="
          current
            ? kindLabels[current.kind] +
              ' · ' +
              decimalsLabel(current.decimals) +
              '. Le code, le type et les décimales ne changent pas. Pour activer ou désactiver la devise, utilisez l’interrupteur de sa carte.'
            : 'Créée active, avec sa grille de frais et ses plafonds KYC à définir. Une devise ne se supprime pas : elle se désactive.'
        "
        icon="currency"
      >
        @if (!current) {
          <fieldset class="cd__kinds">
            <legend class="field__label">Type</legend>
            <div class="cd__segmented">
              @for (k of kinds; track k) {
                <label class="cd__segment" [class.is-selected]="kind() === k">
                  <input
                    type="radio"
                    class="visually-hidden"
                    formControlName="kind"
                    [value]="k"
                    (change)="onKindChange()"
                  />
                  {{ kindLabels[k] }}
                </label>
              }
            </div>
          </fieldset>

          <div class="dialog-row">
            <div class="field dialog-row__wide">
              <label for="cur-code" class="field__label">
                {{ kind() === 'CRYPTO' ? 'Code (symbole boursier)' : 'Code ISO' }}
              </label>
              <input
                id="cur-code"
                class="input"
                formControlName="code"
                autocomplete="off"
                cdkFocusInitial
                [attr.maxlength]="kind() === 'CRYPTO' ? 10 : 3"
                aria-describedby="cur-code-hint"
                (input)="upperCode()"
              />
              <span class="field__hint" id="cur-code-hint"
                >{{ codeHint() }} Il ne pourra plus être modifié.</span
              >
            </div>
            <div class="field">
              <label for="cur-decimals" class="field__label">Décimales</label>
              <select
                id="cur-decimals"
                class="select"
                formControlName="decimals"
                aria-describedby="cur-decimals-hint"
              >
                @for (d of decimalChoices; track d) {
                  <option [ngValue]="d">{{ d }}</option>
                }
              </select>
              <span class="field__hint" id="cur-decimals-hint">{{ decimalsExample() }}</span>
            </div>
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
              [placeholder]="kind() === 'CRYPTO' ? 'Bitcoin' : 'Euro'"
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
              [placeholder]="kind() === 'CRYPTO' ? '₿' : '€'"
              [attr.aria-describedby]="symbolBefore() ? 'cur-symbol-before' : null"
            />
            @if (symbolBefore(); as before) {
              <span class="field__hint" id="cur-symbol-before">Avant : {{ before }}</span>
            }
          </div>
        </div>

        <div class="field">
          <span class="field__label" id="cur-logo-label">Logo</span>
          <div class="cd__logo">
            <kp-currency-logo
              [src]="logoPreview()"
              [symbol]="form.controls.symbol.value || form.controls.code.value || '?'"
              [kind]="kind()"
              [size]="56"
            />
            <div class="cd__logo-actions">
              <label class="btn btn--secondary btn--sm cd__file" for="cur-logo">
                {{ logoPreview() ? 'Changer le logo' : 'Choisir un logo' }}
              </label>
              <input
                id="cur-logo"
                type="file"
                class="visually-hidden"
                [accept]="logoAccept"
                aria-labelledby="cur-logo-label"
                aria-describedby="cur-logo-hint"
                (change)="pickLogo($event)"
              />
              @if (logoPreview()) {
                <button type="button" class="link-button link-button--danger" (click)="dropLogo()">
                  Retirer le logo
                </button>
              }
            </div>
          </div>
          <span class="field__hint" id="cur-logo-hint">
            PNG, JPEG, WebP ou SVG, 200 Ko au plus ; image carrée de préférence.
          </span>
        </div>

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
            {{ submitting() ? 'Enregistrement…' : current ? 'Enregistrer' : 'Ajouter' }}
          </button>
        </ng-container>
      </kp-dialog-shell>
    </form>
  `,
  styles: `
    .cd__kinds {
      margin: 0;
      padding: 0;
      border: 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .cd__segmented {
      display: flex;
      gap: 4px;
      padding: 4px;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 10px;
    }
    .cd__segment {
      flex: 1 1 0;
      display: flex;
      align-items: center;
      justify-content: center;
      height: 36px;
      border-radius: 7px;
      font-size: 14px;
      font-weight: 600;
      color: var(--text-muted);
      cursor: pointer;
      transition:
        background-color 0.15s,
        color 0.15s;
    }
    .cd__segment:hover:not(.is-selected) {
      color: var(--text);
    }
    .cd__segment.is-selected {
      background: linear-gradient(135deg, #2c6ae6 0%, var(--primary) 100%);
      color: #fff;
      box-shadow: 0 1px 3px rgba(11, 31, 68, 0.2);
    }
    .cd__segment:has(:focus-visible),
    .cd__file:has(+ input:focus-visible) {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .cd__logo {
      display: flex;
      align-items: center;
      gap: 16px;
    }
    .cd__logo-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
    }
    .cd__file {
      cursor: pointer;
    }
  `,
})
export class CurrencyDialog {
  readonly ref = inject<DialogRef<string>>(DialogRef);
  private readonly data = inject<CurrencyDialogData>(DIALOG_DATA);
  private readonly api = inject(AdminApi);
  private readonly snackbar = inject(SnackbarService);

  readonly current = this.data.mode === 'edit' ? this.data.currency : null;
  readonly kinds = CURRENCY_KINDS;
  readonly kindLabels = CURRENCY_KIND_LABELS;
  readonly logoAccept = LOGO_ACCEPT;
  readonly decimalChoices = Array.from({ length: MAX_CURRENCY_DECIMALS + 1 }, (_, i) => i);

  private readonly initialKind: CurrencyKind =
    this.data.mode === 'edit' ? this.data.currency.kind : this.data.kind;

  readonly form = inject(NonNullableFormBuilder).group({
    kind: [this.initialKind],
    code: ['', this.current ? [] : [Validators.required]],
    decimals: [DEFAULT_CURRENCY_DECIMALS[this.initialKind]],
    name: [this.current?.name ?? '', [Validators.required, Validators.minLength(2)]],
    symbol: [this.current?.symbol ?? '', Validators.required],
  });
  private readonly value = signal(this.form.getRawValue());
  readonly kind = computed(() => this.value().kind);
  readonly codeHint = computed(() => CODE_HINTS[this.kind()]);
  readonly decimalsExample = computed(() => {
    const d = this.value().decimals;
    return d === 0 ? 'Montants entiers.' : `Ex. : ${(1).toFixed(d).replace('.', ',')}`;
  });
  readonly nameBefore = computed(() =>
    this.current && this.value().name.trim() !== this.current.name ? this.current.name : null,
  );
  readonly symbolBefore = computed(() =>
    this.current && this.value().symbol.trim() !== this.current.symbol ? this.current.symbol : null,
  );

  /** Nouveau fichier choisi (null = aucun) et logo actuel retiré. */
  private readonly logoFile = signal<File | null>(null);
  private readonly logoRemoved = signal(false);
  private readonly localPreview = signal<string | null>(null);
  readonly logoPreview = computed(
    () => this.localPreview() ?? (this.logoRemoved() ? null : (this.current?.logoUrl ?? null)),
  );

  readonly submitting = signal(false);

  constructor() {
    this.form.valueChanges.subscribe(() => this.value.set(this.form.getRawValue()));
    inject(DestroyRef).onDestroy(() => this.revokePreview());
  }

  decimalsLabel(d: number): string {
    return d === 0 ? 'montants entiers' : `${d} décimale${d > 1 ? 's' : ''}`;
  }

  /** Changer de type propose les décimales habituelles (2 pour une monnaie, 8 pour une crypto). */
  onKindChange(): void {
    const kind = this.form.controls.kind.value;
    this.form.controls.decimals.setValue(DEFAULT_CURRENCY_DECIMALS[kind]);
    this.upperCode();
  }

  upperCode(): void {
    const control = this.form.controls.code;
    const allowed = this.kind() === 'CRYPTO' ? /[^A-Z0-9]/g : /[^A-Z]/g;
    const max = this.kind() === 'CRYPTO' ? 10 : 3;
    const upper = control.value.toUpperCase().replace(allowed, '').slice(0, max);
    if (upper !== control.value) control.setValue(upper);
  }

  pickLogo(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!(CURRENCY_LOGO_TYPES as readonly string[]).includes(file.type)) {
      this.snackbar.error('Format non pris en charge : PNG, JPEG, WebP ou SVG.');
      return;
    }
    if (file.size > CURRENCY_LOGO_MAX_BYTES) {
      this.snackbar.error('Logo trop lourd : 200 Ko au plus.');
      return;
    }
    this.revokePreview();
    this.logoFile.set(file);
    this.localPreview.set(URL.createObjectURL(file));
  }

  dropLogo(): void {
    this.revokePreview();
    this.logoFile.set(null);
    this.logoRemoved.set(!!this.current?.logoUrl);
  }

  private revokePreview(): void {
    const url = this.localPreview();
    if (url) URL.revokeObjectURL(url);
    this.localPreview.set(null);
  }

  async submit(): Promise<void> {
    const v = this.form.getRawValue();
    if (!this.current && !CURRENCY_KIND_CODE_PATTERNS[v.kind].test(v.code)) {
      this.snackbar.error(CODE_ERRORS[v.kind]);
      document.getElementById('cur-code')?.focus();
      return;
    }
    if (this.form.invalid) {
      this.snackbar.error('Renseignez le nom (2 caractères au moins) et le symbole.');
      return;
    }
    const name = v.name.trim();
    const symbol = v.symbol.trim();
    const file = this.logoFile();
    this.submitting.set(true);
    try {
      if (!this.current) {
        await this.api.createCurrency({
          kind: v.kind,
          code: v.code,
          name,
          symbol,
          decimals: v.decimals,
        });
        const logoError = file ? await this.uploadAfterCreate(v.code, file) : null;
        this.ref.close(
          logoError
            ? `${v.code} ajoutée, mais le logo n’a pas été enregistré (${logoError}). Réessayez avec « Modifier ».`
            : `${CURRENCY_KIND_LABELS[v.kind]} ${v.code} ajoutée. Ses frais et plafonds sont à définir.`,
        );
        return;
      }

      const code = this.current.code;
      const input: UpdateCurrencyInput = {};
      if (name !== this.current.name) input.name = name;
      if (symbol !== this.current.symbol) input.symbol = symbol;
      const logoChanged = !!file || this.logoRemoved();
      if (Object.keys(input).length === 0 && !logoChanged) {
        this.snackbar.error('Aucune modification à enregistrer.');
        return;
      }
      if (Object.keys(input).length > 0) await this.api.updateCurrency(code, input);
      if (file) await this.api.uploadCurrencyLogo(code, file);
      else if (this.logoRemoved()) await this.api.removeCurrencyLogo(code);
      this.ref.close(`Devise ${code} modifiée.`);
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.submitting.set(false);
    }
  }

  /** La devise est créée : un logo refusé ne doit pas faire croire à un échec de la création. */
  private async uploadAfterCreate(code: string, file: File): Promise<string | null> {
    try {
      await this.api.uploadCurrencyLogo(code, file);
      return null;
    } catch (err) {
      return toApiError(err).message;
    }
  }
}
