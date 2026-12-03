import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { CurrencyDetailDto, CurrencyDto, KycLimitDto } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { ChangesTableComponent } from '../../shared/ui/changes-table.component';
import type { ValueChange } from '../../shared/ui/changes-table.component';
import { DialogShellComponent } from '../../shared/ui/dialog-shell.component';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import {
  LIMIT_FIELDS,
  decimalError,
  displayDecimal,
  fromInput,
  sameDecimal,
  toInput,
} from './settings-values';
import type { LimitField } from './settings-values';
import { SnackbarService } from '../../shared/ui/snackbar.service';

export interface LimitsData {
  currency: CurrencyDto;
  /** « Frais et limites : modifier ». */
  canEdit: boolean;
}

/** Fenêtre « Plafonds KYC » d'une devise (D4, D28) : par transaction, par jour, solde maximum. */
@Component({
  selector: 'kp-limits-dialog',
  imports: [DialogShellComponent, SpinnerComponent, ChangesTableComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './rates-fees.dialog.scss',
  template: `
    <kp-dialog-shell
      titleId="limits-title"
      [title]="'Plafonds KYC — ' + currency.code"
      [subtitle]="currency.name + ' · montants maximum autorisés selon le niveau KYC du compte'"
      icon="shield"
    >
      @if (!detail()) {
        <p class="loading loading--block"><kp-spinner [size]="22" /> Chargement…</p>
      } @else if (reviewing()) {
        <p class="rf__intro">Vérifiez les valeurs avant de les enregistrer.</p>
        <kp-changes-table [changes]="changes()" />
      } @else {
        <section class="rf__section" aria-labelledby="lim-title">
          <h3 class="rf__title" id="lim-title">
            Plafonds en {{ currency.code }}
            <span class="rf__title-note">· case vide = à définir</span>
          </h3>
          <p class="lim__legend">
            Le niveau KYC d'un compte dépend des vérifications d'identité validées par l'équipe.
            Plus le niveau est élevé, plus les plafonds peuvent l'être.
          </p>
          <div class="rf__frame">
            <table class="table table--compact table--stack rf__fees lim__table">
              <thead>
                <tr>
                  <th scope="col">Niveau</th>
                  @for (f of fields; track f.key) {
                    <th scope="col">{{ f.label }}</th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (limit of limits(); track limit.level) {
                  <tr>
                    <th scope="row" class="rf__op lim__level">
                      <span class="lim__level-name">Niveau {{ limit.level }}</span>
                      <span class="lim__level-desc">{{ levelHints[limit.level] }}</span>
                    </th>
                    @for (f of fields; track f.key) {
                      @let id = limitId(limit.level, f.key);
                      <td [attr.data-label]="f.label">
                        <div class="rf__cell">
                          <input
                            class="input input--cell lim__input"
                            inputmode="decimal"
                            autocomplete="off"
                            placeholder="—"
                            [id]="id"
                            [value]="value(limit, f.key)"
                            [disabled]="!data.canEdit"
                            [attr.aria-label]="f.label + ' — niveau ' + limit.level"
                            [attr.aria-invalid]="errors()[id] ? true : null"
                            [attr.aria-describedby]="errors()[id] ? id + '-error' : null"
                            (input)="set(limit, f.key, $any($event.target).value)"
                          />
                          @if (errors()[id]; as e) {
                            <span class="field__error" [id]="id + '-error'">{{ e }}</span>
                          }
                        </div>
                      </td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <p class="field__hint">
            Le plafond par transaction ne peut pas dépasser le plafond par jour. Montants en
            {{ currency.code }} ({{ currency.symbol }}).
          </p>
        </section>
      }

      <ng-container ngProjectAs="[dialogFooter]">
        @if (reviewing()) {
          <button
            type="button"
            class="btn btn--secondary"
            [disabled]="saving()"
            (click)="reviewing.set(false)"
          >
            Retour
          </button>
          <button
            type="button"
            class="btn btn--primary"
            [disabled]="saving()"
            [attr.aria-busy]="saving() || null"
            (click)="save()"
          >
            @if (saving()) {
              <kp-spinner />
            }
            {{ saving() ? 'Enregistrement…' : confirmLabel() }}
          </button>
        } @else {
          <button type="button" class="btn btn--secondary" (click)="ref.close()">
            {{ data.canEdit ? 'Annuler' : 'Fermer' }}
          </button>
          @if (data.canEdit) {
            <button
              type="button"
              class="btn btn--primary"
              [disabled]="!detail() || changes().length === 0"
              (click)="review()"
            >
              Enregistrer
            </button>
          }
        }
      </ng-container>
    </kp-dialog-shell>
  `,
  styles: `
    /* Le tableau tient dans la fenêtre : cases fluides, pas de défilement horizontal */
    .lim__table {
      min-width: 0 !important;
      table-layout: fixed;
    }
    .lim__table th[scope='col']:first-child {
      width: 32%;
    }
    .lim__input {
      width: 100% !important;
      min-width: 0;
    }
    .lim__level {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .lim__level-name {
      font-weight: 600;
    }
    .lim__level-desc {
      font-size: 12px;
      line-height: 1.4;
      color: var(--text-muted);
    }
    .lim__legend {
      margin: 0;
      font-size: 13px;
      line-height: 1.5;
      color: var(--text-body);
    }
  `,
})
export class LimitsDialog {
  readonly ref = inject<DialogRef<string>>(DialogRef);
  readonly data = inject<LimitsData>(DIALOG_DATA);
  private readonly api = inject(AdminApi);
  private readonly snackbar = inject(SnackbarService);

  readonly currency = this.data.currency;
  readonly fields = LIMIT_FIELDS;
  /** Ce que recouvre chaque niveau (SPECS §2, D7 ; maquette Main.dc.html « Sans KYC (niveau 0) »). */
  readonly levelHints: Record<number, string> = {
    0: 'Compte sans vérification d’identité',
    1: 'Identité vérifiée : pièce et selfie validés',
    2: 'Vérification complète — obligatoire pour les agents et marchands',
  };

  readonly detail = signal<CurrencyDetailDto | null>(null);
  readonly draft = signal<Record<number, Record<LimitField, string>>>({});
  readonly reviewing = signal(false);
  readonly saving = signal(false);

  readonly limits = computed<KycLimitDto[]>(() =>
    [...(this.detail()?.limits ?? [])].sort((a, b) => a.level - b.level),
  );

  readonly errors = computed<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const limit of this.limits()) {
      const d = this.draft()[limit.level];
      if (!d) continue;
      for (const f of LIMIT_FIELDS) {
        const e = decimalError(d[f.key], 'amount', false, this.currency.decimals);
        if (e) out[this.limitId(limit.level, f.key)] = e;
      }
      const perTx = fromInput(d.perTransaction);
      const perDay = fromInput(d.perDay);
      const id = this.limitId(limit.level, 'perTransaction');
      if (!out[id] && perTx !== null && perDay !== null && Number(perTx) > Number(perDay)) {
        out[id] = 'Ne peut pas dépasser le plafond par jour.';
      }
    }
    return out;
  });

  readonly changedRows = computed(() =>
    this.limits()
      .map((limit) => {
        const d = this.draft()[limit.level]!;
        const row = {
          level: limit.level,
          perTransaction: fromInput(d.perTransaction),
          perDay: fromInput(d.perDay),
          maxBalance: fromInput(d.maxBalance),
        };
        return LIMIT_FIELDS.some((f) => !sameDecimal(limit[f.key], row[f.key]))
          ? { limit, row }
          : null;
      })
      .filter((x) => x !== null),
  );

  readonly changes = computed<ValueChange[]>(() => {
    const list: ValueChange[] = [];
    for (const { limit, row } of this.changedRows()) {
      for (const f of LIMIT_FIELDS) {
        if (!sameDecimal(limit[f.key], row[f.key])) {
          list.push({
            section: `Plafonds KYC en ${this.currency.code}`,
            label: `Niveau ${limit.level} · ${f.label}`,
            before: displayDecimal(
              limit[f.key],
              'amount',
              this.currency.symbol,
              this.currency.decimals,
            ),
            after: displayDecimal(
              row[f.key],
              'amount',
              this.currency.symbol,
              this.currency.decimals,
            ),
          });
        }
      }
    }
    return list;
  });

  readonly confirmLabel = computed(() =>
    this.changes().length === 1
      ? 'Enregistrer la modification'
      : `Enregistrer les ${this.changes().length} modifications`,
  );

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const detail = await this.api.currencyDetail(this.currency.code);
      this.draft.set(
        Object.fromEntries(
          (detail.limits ?? []).map((l) => [
            l.level,
            {
              perTransaction: toInput(l.perTransaction),
              perDay: toInput(l.perDay),
              maxBalance: toInput(l.maxBalance),
            },
          ]),
        ),
      );
      this.detail.set(detail);
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    }
  }

  limitId(level: number, field: LimitField): string {
    return `lim-${level}-${field}`;
  }

  value(limit: KycLimitDto, field: LimitField): string {
    return this.draft()[limit.level]?.[field] ?? '';
  }

  set(limit: KycLimitDto, field: LimitField, value: string): void {
    this.draft.update((d) => ({ ...d, [limit.level]: { ...d[limit.level]!, [field]: value } }));
  }

  review(): void {
    const firstInvalid = Object.keys(this.errors())[0];
    if (firstInvalid) {
      this.snackbar.error('Corrigez les valeurs signalées en rouge.');
      document.getElementById(firstInvalid)?.focus();
      return;
    }
    if (this.changes().length > 0) this.reviewing.set(true);
  }

  async save(): Promise<void> {
    this.saving.set(true);
    const count = this.changes().length;
    try {
      await this.api.updateLimits({
        currency: this.currency.code,
        limits: this.changedRows().map((x) => x.row),
      });
      this.ref.close(
        `${this.currency.code} : ${count === 1 ? '1 plafond enregistré' : `${count} plafonds enregistrés`}.`,
      );
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
      this.reviewing.set(false);
    } finally {
      this.saving.set(false);
    }
  }
}
