import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import type { OnInit } from '@angular/core';
import {
  FormsModule,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { formatDate, formatPhone, normalizePhone } from '../../domain';
import type { SavedRecipientDto } from '../../domain';
import { toApiError } from '../../core/api/api-error';
import { SpaceApiService } from '../../core/space/space-api.service';
import { SpaceStore } from '../../core/space/space.store';
import { congoPhone } from '../../core/util/pin-validator';
import { ConfirmDialog } from '../../shared/ui/confirm.dialog';
import type { ConfirmData } from '../../shared/ui/confirm.dialog';
import { IconComponent } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';

/** Carnet de destinataires du client (D44) : ajout par numéro, surnom, retrait, envoi rapide. */
@Component({
  selector: 'kp-space-recipients-page',
  imports: [
    ReactiveFormsModule,
    FormsModule,
    RouterLink,
    IconComponent,
    PageHeaderComponent,
    SpinnerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-page-header
      icon="users"
      title="Mes destinataires"
      subtitle="Les clients à qui vous envoyez souvent de l’argent."
    />

    <div class="page-body">
      <div class="page-split">
        <section class="card">
          <div class="card__head">
            <h2 class="card__title">
              Carnet
              @if (items()?.length) {
                <span class="srp__count">{{ items()!.length }}</span>
              }
            </h2>
          </div>
          @if (items(); as list) {
            <ul class="srp__list">
              @for (r of list; track r.id) {
                <li class="srp__item">
                  <span class="srp__avatar" aria-hidden="true">{{ initial(r) }}</span>
                  <div class="srp__text">
                    @if (editing() === r.id) {
                      <form class="srp__rename" (ngSubmit)="rename(r)">
                        <label class="visually-hidden" [attr.for]="'nick-' + r.id">Surnom</label>
                        <input
                          [id]="'nick-' + r.id"
                          class="input"
                          name="nickname"
                          maxlength="60"
                          [(ngModel)]="draft"
                          placeholder="Surnom"
                        />
                        <button type="submit" class="btn btn--primary btn--sm">Enregistrer</button>
                        <button type="button" class="btn btn--secondary btn--sm" (click)="cancel()">
                          Annuler
                        </button>
                      </form>
                    } @else {
                      <strong>{{ r.nickname ?? r.name }}</strong>
                    }
                    <span class="srp__meta">
                      @if (r.nickname) {
                        {{ r.name }} ·
                      }
                      {{ phone(r.phone) }}
                      @if (r.lastUsedAt) {
                        · Dernier envoi le {{ date(r.lastUsedAt) }}
                      }
                    </span>
                  </div>
                  <div class="srp__actions">
                    <a
                      class="btn btn--primary btn--sm"
                      [routerLink]="home() + '/envoyer'"
                      [queryParams]="{ to: r.phone }"
                      ><kp-icon name="send" [size]="16" />Envoyer</a
                    >
                    <button
                      type="button"
                      class="btn btn--secondary btn--sm srp__icon"
                      [attr.aria-label]="'Modifier le surnom de ' + r.name"
                      (click)="edit(r)"
                    >
                      <kp-icon name="pencil" [size]="16" />
                    </button>
                    <button
                      type="button"
                      class="btn btn--secondary btn--sm srp__icon"
                      [attr.aria-label]="'Retirer ' + r.name + ' de mes destinataires'"
                      (click)="remove(r)"
                    >
                      <kp-icon name="trash" [size]="16" />
                    </button>
                  </div>
                </li>
              } @empty {
                <li class="srp__empty">
                  Aucun destinataire enregistré. Ajoutez-en un avec le formulaire, ou cochez «
                  Ajouter à mes destinataires » lors d’un envoi.
                </li>
              }
            </ul>
          } @else {
            <div class="srp__loading"><kp-spinner /></div>
          }
        </section>

        <aside class="page-split__side">
          <section class="card">
            <h2 class="card__title srp__side-title">Ajouter un destinataire</h2>
            <p class="srp__lead">Un client KinPay Cash, avec son numéro de téléphone.</p>
            <form class="srp__add" [formGroup]="form" (ngSubmit)="add()" novalidate>
              <div class="field">
                <label for="r-phone" class="field__label">Numéro du client</label>
                <input
                  id="r-phone"
                  type="tel"
                  inputmode="tel"
                  class="input"
                  formControlName="phone"
                  autocomplete="off"
                  placeholder="081 234 5678"
                  [attr.aria-invalid]="form.controls.phone.invalid && form.controls.phone.touched"
                />
                @if (form.controls.phone.touched && form.controls.phone.errors; as e) {
                  <span class="field__error">{{
                    e['phone'] ?? 'Indiquez le numéro du client.'
                  }}</span>
                }
              </div>
              <div class="field">
                <label for="r-nick" class="field__label">Surnom (facultatif)</label>
                <input
                  id="r-nick"
                  type="text"
                  class="input"
                  formControlName="nickname"
                  maxlength="60"
                  placeholder="Par exemple : Maman"
                />
              </div>
              <div>
                <button
                  type="submit"
                  class="btn btn--primary"
                  [disabled]="adding()"
                  [attr.aria-busy]="adding() || null"
                >
                  @if (adding()) {
                    <kp-spinner />
                  }
                  Ajouter
                </button>
              </div>
            </form>
          </section>
        </aside>
      </div>
    </div>
  `,
  styles: `
    .srp__side-title {
      margin-bottom: 4px;
    }
    .srp__lead {
      font-size: 13px;
      color: var(--text-muted);
      margin-bottom: 16px;
    }
    .srp__add {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .srp__count {
      margin-left: 6px;
      padding: 1px 8px;
      border-radius: var(--radius-pill);
      background: var(--primary-soft);
      color: var(--primary-hover);
      font-size: 12px;
      font-weight: 700;
      vertical-align: middle;
    }
    .srp__list {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .srp__item {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 0;
      border-bottom: 1px solid var(--border);
    }
    .srp__item:last-child {
      border-bottom: 0;
    }
    .srp__avatar {
      flex: 0 0 40px;
      height: 40px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      color: var(--primary-hover);
      background: var(--primary-soft);
    }
    .srp__text {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .srp__meta {
      font-size: 12.5px;
      color: var(--text-muted);
    }
    .srp__rename {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
    .srp__rename .input {
      flex: 1 1 160px;
    }
    .srp__actions {
      display: flex;
      gap: 6px;
      flex-shrink: 0;
    }
    .srp__icon {
      padding-left: 10px;
      padding-right: 10px;
    }
    .srp__empty {
      color: var(--text-muted);
      font-size: 13.5px;
      padding: 12px 0;
    }
    .srp__loading {
      display: flex;
      justify-content: center;
      padding: 32px;
    }
    @media (max-width: 560px) {
      .srp__item {
        flex-wrap: wrap;
      }
      .srp__text {
        flex-basis: calc(100% - 52px);
      }
      .srp__actions {
        width: 100%;
        padding-left: 52px;
      }
    }
  `,
})
export class SpaceRecipientsPage implements OnInit {
  private readonly api = inject(SpaceApiService);
  private readonly store = inject(SpaceStore);
  private readonly snackbar = inject(SnackbarService);
  private readonly dialog = inject(Dialog);

  readonly home = this.store.home;
  readonly items = signal<SavedRecipientDto[] | null>(null);
  readonly adding = signal(false);
  readonly editing = signal<string | null>(null);
  draft = '';
  readonly date = formatDate;

  readonly form = inject(NonNullableFormBuilder).group({
    phone: ['', [Validators.required, congoPhone]],
    nickname: [''],
  });

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    try {
      this.items.set(await this.api.recipients());
    } catch (err) {
      this.items.set([]);
      this.snackbar.error(toApiError(err).message);
    }
  }

  phone(value: string): string {
    return formatPhone(value);
  }

  initial(r: SavedRecipientDto): string {
    return (r.nickname ?? r.name).trim().charAt(0).toUpperCase();
  }

  async add(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { phone, nickname } = this.form.getRawValue();
    this.adding.set(true);
    try {
      const added = await this.api.addRecipient({
        phone: normalizePhone(phone),
        nickname: nickname.trim() || null,
      });
      this.form.reset();
      this.snackbar.success(`${added.name} est ajouté à vos destinataires.`);
      await this.load();
    } catch (err) {
      const e = toApiError(err);
      this.snackbar.error(Object.values(e.fields)[0] ?? e.message);
    } finally {
      this.adding.set(false);
    }
  }

  edit(r: SavedRecipientDto): void {
    this.draft = r.nickname ?? '';
    this.editing.set(r.id);
  }

  cancel(): void {
    this.editing.set(null);
  }

  async rename(r: SavedRecipientDto): Promise<void> {
    try {
      await this.api.renameRecipient(r.id, this.draft.trim() || null);
      this.editing.set(null);
      await this.load();
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    }
  }

  async remove(r: SavedRecipientDto): Promise<void> {
    const ref = this.dialog.open<boolean, ConfirmData>(ConfirmDialog, {
      data: {
        title: `Retirer ${r.nickname ?? r.name} ?`,
        message: 'Il ne sera plus proposé lors de vos envois. Vous pourrez l’ajouter à nouveau.',
        confirmLabel: 'Retirer',
        icon: 'alert',
        tone: 'danger',
        danger: true,
      },
      panelClass: 'kp-dialog-panel',
    });
    if (!(await firstValueFrom(ref.closed))) return;
    try {
      await this.api.removeRecipient(r.id);
      this.snackbar.success('Destinataire retiré.');
      await this.load();
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    }
  }
}
