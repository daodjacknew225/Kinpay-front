import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  ID_TYPES,
  ID_TYPE_LABELS,
  KYC_DOCUMENT_KIND_LABELS,
  KYC_DOCUMENT_MAX_BYTES,
  KYC_DOCUMENT_TYPES,
  KYC_REQUIRED_DOCUMENTS,
} from '../../domain';
import type { AccountType, IdType, KycDocumentKind, KycProfile } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { downscaleImage } from '../../core/util/image';
import { DialogShellComponent } from '../../shared/ui/dialog-shell.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';

export interface SubmitKycData {
  account: { id: string; displayName: string; type: AccountType; kycLevel: number };
  /** Un complément a été demandé : seuls les documents à remplacer sont à fournir. */
  complement: boolean;
}

interface Picked {
  file: File;
  preview: string;
}

/** Contenu base64 (sans le préfixe « data:… ») d'une image. */
function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * « Déposer un dossier KYC » (D36), ex. au guichet : niveau demandé, pièce d'identité et photos
 * (réduites à 2000 px pour rester lisibles). Se ferme avec le message de succès.
 */
@Component({
  selector: 'kp-submit-kyc-dialog',
  imports: [FormsModule, DialogShellComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="dialog-form" (ngSubmit)="submit()" novalidate>
      <kp-dialog-shell
        titleId="submit-kyc-title"
        [title]="data.complement ? 'Déposer le complément' : 'Déposer un dossier KYC'"
        [subtitle]="
          data.account.displayName +
          (data.complement
            ? ' · ajoutez les documents à remplacer ; les autres restent au dossier.'
            : ' · le dossier part dans la file « Validation KYC ».')
        "
        icon="shield"
      >
        <div class="dialog-row">
          <div class="field">
            <span class="field__label" id="sk-level-label">Niveau demandé</span>
            @if (profile === 'CLIENT') {
              <div class="sk__levels" role="radiogroup" aria-labelledby="sk-level-label">
                @for (l of levels; track l) {
                  <label class="sk__level" [class.is-selected]="level() === l">
                    <input
                      type="radio"
                      class="visually-hidden"
                      name="level"
                      [value]="l"
                      [checked]="level() === l"
                      (change)="level.set(l)"
                    />
                    Niveau {{ l }}
                  </label>
                }
              </div>
            } @else {
              <span class="sk__fixed"
                >Niveau 2 ({{ profile === 'AGENT' ? 'agent' : 'marchand' }})</span
              >
            }
          </div>
          <div class="field">
            <label for="sk-idtype" class="field__label">Type de pièce</label>
            <select
              id="sk-idtype"
              name="idType"
              class="select"
              [ngModel]="idType()"
              (ngModelChange)="idType.set($event)"
            >
              @for (t of idTypes; track t) {
                <option [value]="t">{{ idTypeLabels[t] }}</option>
              }
            </select>
          </div>
        </div>

        <div class="field">
          <label for="sk-idnumber" class="field__label">Numéro de la pièce</label>
          <input
            id="sk-idnumber"
            name="idNumber"
            class="input"
            autocomplete="off"
            spellcheck="false"
            [attr.aria-invalid]="submitted() && idNumberError() ? true : null"
            aria-describedby="sk-idnumber-hint"
            [ngModel]="idNumber()"
            (ngModelChange)="idNumber.set($event)"
          />
          @if (submitted() && idNumberError(); as e) {
            <span class="field__error" id="sk-idnumber-hint">{{ e }}</span>
          } @else {
            <span class="field__hint" id="sk-idnumber-hint"
              >Chiffré à l'enregistrement : seuls les 4 derniers caractères seront affichés.</span
            >
          }
        </div>

        <div class="field">
          <span class="field__label">Photos</span>
          <ul class="sk__docs">
            @for (kind of kinds; track kind) {
              @let p = picked()[kind];
              <li class="sk__doc" [class.is-missing]="submitted() && missing().includes(kind)">
                @if (p) {
                  <img [src]="p.preview" [alt]="kindLabels[kind]" />
                } @else {
                  <span class="sk__placeholder" aria-hidden="true">📷</span>
                }
                <span class="sk__doc-name">{{ kindLabels[kind] }}</span>
                <label class="btn btn--secondary btn--sm sk__pick" [for]="'sk-' + kind">
                  {{ p ? 'Remplacer' : 'Choisir' }}
                </label>
                <input
                  type="file"
                  class="visually-hidden"
                  [id]="'sk-' + kind"
                  [accept]="accept"
                  [attr.aria-label]="kindLabels[kind]"
                  (change)="pick(kind, $event)"
                />
              </li>
            }
          </ul>
          <span class="field__hint">
            JPEG, PNG ou WebP. Photo nette, pièce entière, sans reflet.
            {{ data.complement ? 'Ne fournissez que les documents à remplacer.' : '' }}
          </span>
        </div>

        <ng-container ngProjectAs="[dialogFooter]">
          <button type="button" class="btn btn--secondary" (click)="ref.close()">Annuler</button>
          <button
            type="submit"
            class="btn btn--primary"
            [disabled]="saving()"
            [attr.aria-busy]="saving() || null"
          >
            @if (saving()) {
              <kp-spinner />
            }
            {{ saving() ? 'Envoi…' : 'Déposer le dossier' }}
          </button>
        </ng-container>
      </kp-dialog-shell>
    </form>
  `,
  styles: `
    .sk__levels {
      display: flex;
      gap: 4px;
      padding: 4px;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 10px;
    }
    .sk__level {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      height: 32px;
      border-radius: 7px;
      font-size: 14px;
      font-weight: 600;
      color: var(--text-muted);
      cursor: pointer;
    }
    .sk__level.is-selected {
      background: linear-gradient(135deg, #2c6ae6 0%, var(--primary) 100%);
      color: #fff;
    }
    .sk__level:has(:focus-visible) {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .sk__fixed {
      height: 40px;
      display: flex;
      align-items: center;
      font-size: 14px;
      font-weight: 600;
    }
    .sk__docs {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
      gap: 12px;
    }
    .sk__doc {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      padding: 8px;
      border: 1px dashed var(--input-border);
      border-radius: var(--radius-sm);
      text-align: center;
    }
    .sk__doc.is-missing {
      border-color: var(--danger-border);
      background: var(--danger-bg);
    }
    .sk__doc img,
    .sk__placeholder {
      width: 100%;
      height: 84px;
      border-radius: 6px;
      object-fit: cover;
      background: var(--divider);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 22px;
    }
    .sk__doc-name {
      font-size: 13px;
      font-weight: 600;
    }
    .sk__pick {
      cursor: pointer;
    }
    .sk__doc:has(input:focus-visible) .sk__pick {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
  `,
})
export class SubmitKycDialog {
  readonly ref = inject<DialogRef<string>>(DialogRef);
  readonly data = inject<SubmitKycData>(DIALOG_DATA);
  private readonly api = inject(AdminApi);
  private readonly snackbar = inject(SnackbarService);

  readonly profile = this.data.account.type as KycProfile;
  readonly kinds = KYC_REQUIRED_DOCUMENTS[this.profile];
  readonly kindLabels = KYC_DOCUMENT_KIND_LABELS;
  readonly idTypes = ID_TYPES;
  readonly idTypeLabels = ID_TYPE_LABELS;
  readonly accept = KYC_DOCUMENT_TYPES.join(',');
  /** Niveaux au-dessus du niveau actuel du client (le marchand et l'agent visent le niveau 2). */
  readonly levels = [1, 2].filter((l) => l > this.data.account.kycLevel) as (1 | 2)[];

  readonly level = signal<1 | 2>(this.profile === 'CLIENT' ? (this.levels[0] ?? 2) : 2);
  readonly idType = signal<IdType>('VOTER_CARD');
  readonly idNumber = signal('');
  readonly picked = signal<Partial<Record<KycDocumentKind, Picked>>>({});
  readonly submitted = signal(false);
  readonly saving = signal(false);

  readonly idNumberError = computed(() =>
    /^[A-Z0-9]{4,30}$/.test(this.idNumber().replace(/[\s-]/g, '').toUpperCase())
      ? null
      : 'Numéro de pièce : 4 à 30 lettres ou chiffres.',
  );
  /** Photos manquantes (aucune exigée pour un complément : seulement celles à remplacer). */
  readonly missing = computed(() =>
    this.data.complement ? [] : this.kinds.filter((k) => !this.picked()[k]),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      for (const p of Object.values(this.picked())) if (p) URL.revokeObjectURL(p.preview);
    });
  }

  pick(kind: KycDocumentKind, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!(KYC_DOCUMENT_TYPES as readonly string[]).includes(file.type)) {
      this.snackbar.error('Format non pris en charge : JPEG, PNG ou WebP.');
      return;
    }
    const previous = this.picked()[kind];
    if (previous) URL.revokeObjectURL(previous.preview);
    this.picked.update((p) => ({ ...p, [kind]: { file, preview: URL.createObjectURL(file) } }));
  }

  async submit(): Promise<void> {
    this.submitted.set(true);
    if (this.idNumberError()) {
      this.snackbar.error(this.idNumberError()!);
      document.getElementById('sk-idnumber')?.focus();
      return;
    }
    if (this.missing().length) {
      this.snackbar.error(
        `Il manque : ${this.missing()
          .map((k) => KYC_DOCUMENT_KIND_LABELS[k].toLowerCase())
          .join(', ')}.`,
      );
      return;
    }
    const chosen = Object.entries(this.picked()) as [KycDocumentKind, Picked][];
    if (chosen.length === 0) {
      this.snackbar.error('Ajoutez au moins une photo.');
      return;
    }
    this.saving.set(true);
    try {
      const documents = [];
      for (const [kind, p] of chosen) {
        const photo = await downscaleImage(p.file, 2000, 0.9);
        if (photo.size > KYC_DOCUMENT_MAX_BYTES) {
          this.snackbar.error(`${KYC_DOCUMENT_KIND_LABELS[kind]} trop lourde : 3 Mo au plus.`);
          return;
        }
        documents.push({
          kind,
          mimeType: photo.type as (typeof KYC_DOCUMENT_TYPES)[number],
          data: await toBase64(photo),
        });
      }
      await this.api.submitKyc(this.data.account.id, {
        requestedLevel: this.level(),
        idType: this.idType(),
        idNumber: this.idNumber(),
        documents,
      });
      this.ref.close(
        this.data.complement
          ? 'Complément déposé : le dossier est de nouveau en attente.'
          : 'Dossier KYC déposé : il attend une décision.',
      );
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.saving.set(false);
    }
  }
}
