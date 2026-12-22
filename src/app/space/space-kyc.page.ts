import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import type { OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  ID_TYPES,
  ID_TYPE_LABELS,
  KYC_DOCUMENT_KIND_LABELS,
  KYC_DOCUMENT_MAX_BYTES,
  KYC_DOCUMENT_TYPES,
  formatDate,
} from '../domain';
import type { IdType, KycDocumentKind, SpaceKycDto } from '../domain';
import { toApiError } from '../core/api/api-error';
import { SpaceApiService } from '../core/space/space-api.service';
import { SpaceStore } from '../core/space/space.store';
import { downscaleImage, toBase64 } from '../core/util/image';
import { IconComponent } from '../shared/ui/icon.component';
import type { IconName } from '../shared/ui/icon.component';
import { PageHeaderComponent } from '../shared/ui/page-header.component';
import { SnackbarService } from '../shared/ui/snackbar.service';
import { SpinnerComponent } from '../shared/ui/spinner.component';

interface Picked {
  file: File;
  preview: string;
}

/** Consigne affichée sous chaque photo demandée. */
const PHOTO_HINTS: Record<KycDocumentKind, { hint: string; icon: IconName }> = {
  ID_FRONT: { hint: 'Face avec votre photo, entière et lisible.', icon: 'id-card' },
  ID_BACK: { hint: 'Dos de la même pièce, entier et lisible.', icon: 'id-card' },
  SELFIE: { hint: 'Votre visage de face, bien éclairé, sans lunettes.', icon: 'user' },
  RCCM: { hint: 'Registre du commerce, toutes les pages utiles.', icon: 'file' },
};

const LEVEL_TEXT: Record<1 | 2, string> = {
  1: 'Plafonds de base pour vos opérations.',
  2: 'Plafonds relevés et accès à la carte virtuelle.',
};

const ID_NUMBER = /^[A-Z0-9]{4,30}$/;

/**
 * « Vérifier mon identité » (D52) : le titulaire dépose son dossier KYC (pièce d'identité, photos,
 * date de naissance si le compte n'en a pas) ou le complément demandé, puis suit la décision de
 * l'équipe. Photos réduites à 2000 px avant l'envoi, comme dans la console (D36).
 */
@Component({
  selector: 'kp-space-kyc-page',
  imports: [FormsModule, RouterLink, IconComponent, PageHeaderComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-page-header
      icon="shield-check"
      title="Vérifier mon identité"
      subtitle="Votre pièce d’identité et un selfie, examinés par l’équipe KinPay Cash."
    />

    <div class="page-body">
      @if (loading()) {
        <p class="loading loading--block"><kp-spinner [size]="24" /> Chargement…</p>
      } @else if (loadError(); as e) {
        <p class="alert alert--error" role="alert">{{ e }}</p>
      } @else if (view(); as v) {
        <div class="page-split">
          <div class="page-split__main">
            <!-- Niveau et état du dernier dossier -->
            <section class="card kyc-status" data-status [attr.data-state]="state()">
              <div class="kyc-levels" aria-label="Niveau de vérification">
                @for (l of [0, 1, 2]; track l) {
                  <span
                    class="kyc-levels__step"
                    [class.kyc-levels__step--done]="l <= v.kycLevel"
                    [attr.aria-current]="l === v.kycLevel ? 'step' : null"
                  >
                    <span class="kyc-levels__dot">
                      @if (l <= v.kycLevel) {
                        <kp-icon name="check" [size]="14" />
                      } @else {
                        {{ l }}
                      }
                    </span>
                    Niveau {{ l }}
                  </span>
                }
              </div>

              @switch (state()) {
                @case ('pending') {
                  <div class="kyc-banner kyc-banner--info" data-pending>
                    <kp-icon name="clock" [size]="22" />
                    <div>
                      <strong>Dossier en cours d’examen</strong>
                      <p>
                        Déposé le {{ date(v.submission!.submittedAt) }} · niveau
                        {{ v.submission!.requestedLevel }} demandé · {{ v.submission!.idTypeLabel }}
                        {{ v.submission!.idNumberMasked }}. La décision s’affichera ici.
                      </p>
                    </div>
                  </div>
                }
                @case ('info') {
                  <div class="kyc-banner kyc-banner--warning" data-info-requested>
                    <kp-icon name="alert" [size]="22" />
                    <div>
                      <strong>Complément demandé : {{ v.submission!.reasonLabel }}</strong>
                      <p>
                        Envoyez de nouveau les photos concernées ci-dessous ; les autres restent à
                        votre dossier.
                      </p>
                    </div>
                  </div>
                }
                @case ('rejected') {
                  <div class="kyc-banner kyc-banner--error" data-rejected>
                    <kp-icon name="alert" [size]="22" />
                    <div>
                      <strong>Dossier refusé : {{ v.submission!.reasonLabel }}</strong>
                      <p>Vous pouvez déposer un nouveau dossier, en tenant compte de ce motif.</p>
                    </div>
                  </div>
                }
                @case ('verified') {
                  <div class="kyc-banner kyc-banner--success" data-verified>
                    <kp-icon name="shield-check" [size]="22" />
                    <div>
                      <strong>Identité vérifiée au niveau {{ v.kycLevel }}</strong>
                      <p>
                        C’est le niveau le plus élevé : toutes les opérations vous sont ouvertes.
                      </p>
                    </div>
                  </div>
                }
                @case ('upgrade') {
                  <div class="kyc-banner kyc-banner--success" data-upgrade>
                    <kp-icon name="shield-check" [size]="22" />
                    <div>
                      <strong>Niveau {{ v.kycLevel }} validé</strong>
                      <p>
                        Passez au niveau 2 pour relever vos plafonds et activer la carte virtuelle.
                      </p>
                    </div>
                  </div>
                }
                @default {
                  <div class="kyc-banner kyc-banner--info" data-new>
                    <kp-icon name="id-card" [size]="22" />
                    <div>
                      <strong>Votre compte n’est pas encore vérifié</strong>
                      <p>
                        Quelques minutes suffisent : votre pièce d’identité, un selfie, et notre
                        équipe s’occupe du reste.
                      </p>
                    </div>
                  </div>
                }
              }
            </section>

            @if (v.canSubmit) {
              <form class="card kyc-form" (ngSubmit)="submit()" novalidate data-form>
                @if (!complement() && v.levels.length > 1) {
                  <fieldset class="kyc-section">
                    <legend class="kyc-section__title">Niveau demandé</legend>
                    <div class="kyc-choices">
                      @for (l of v.levels; track l) {
                        <label class="kyc-choice" [class.kyc-choice--on]="level() === l">
                          <input
                            type="radio"
                            name="level"
                            [value]="l"
                            [checked]="level() === l"
                            (change)="level.set(l)"
                            [attr.data-level]="l"
                          />
                          <span class="kyc-choice__title">Niveau {{ l }}</span>
                          <span class="kyc-choice__text">{{ levelText[l] }}</span>
                        </label>
                      }
                    </div>
                    <p class="kyc-hint">Les mêmes pièces sont demandées pour les deux niveaux.</p>
                  </fieldset>
                }

                <fieldset class="kyc-section">
                  <legend class="kyc-section__title">Votre pièce d’identité</legend>
                  <div class="kyc-grid">
                    <div class="field">
                      <label for="kyc-id-type" class="field__label">Type de pièce</label>
                      <select
                        id="kyc-id-type"
                        class="select"
                        name="idType"
                        [ngModel]="idType()"
                        (ngModelChange)="idType.set($event)"
                      >
                        @for (t of idTypes; track t) {
                          <option [value]="t">{{ idTypeLabels[t] }}</option>
                        }
                      </select>
                    </div>
                    <div class="field">
                      <label for="kyc-id-number" class="field__label">Numéro de la pièce</label>
                      <input
                        id="kyc-id-number"
                        class="input"
                        name="idNumber"
                        autocomplete="off"
                        [ngModel]="idNumber()"
                        (ngModelChange)="idNumber.set($event)"
                        [attr.aria-invalid]="submitted() && !!idNumberError()"
                      />
                      @if (submitted() && idNumberError(); as e) {
                        <span class="field__error">{{ e }}</span>
                      } @else if (complement()) {
                        <span class="field__hint"
                          >Indiquez-le de nouveau, tel qu’il figure sur la pièce.</span
                        >
                      }
                    </div>
                    @if (v.birthDateRequired) {
                      <div class="field">
                        <label for="kyc-birth" class="field__label">Date de naissance</label>
                        <input
                          id="kyc-birth"
                          class="input"
                          type="date"
                          name="birthDate"
                          [max]="today"
                          [ngModel]="birthDate()"
                          (ngModelChange)="birthDate.set($event)"
                          [attr.aria-invalid]="submitted() && !birthDate()"
                        />
                        @if (submitted() && !birthDate()) {
                          <span class="field__error">Indiquez votre date de naissance.</span>
                        }
                      </div>
                    }
                  </div>
                </fieldset>

                <fieldset class="kyc-section">
                  <legend class="kyc-section__title">Photos</legend>
                  @if (complement()) {
                    <p class="kyc-hint">Ajoutez seulement les photos à remplacer.</p>
                  }
                  <div class="kyc-photos">
                    @for (k of v.requiredDocuments; track k) {
                      <div
                        class="kyc-photo"
                        [class.kyc-photo--missing]="submitted() && missing().includes(k)"
                        [attr.data-photo]="k"
                      >
                        <input
                          #file
                          type="file"
                          class="kyc-photo__input"
                          [id]="'kyc-photo-' + k"
                          [accept]="accept"
                          (change)="pick(k, $event)"
                        />
                        @if (picked()[k]; as p) {
                          <img class="kyc-photo__preview" [src]="p.preview" [alt]="kindLabels[k]" />
                        } @else {
                          <span class="kyc-photo__icon" aria-hidden="true"
                            ><kp-icon [name]="hints[k].icon" [size]="26"
                          /></span>
                        }
                        <span class="kyc-photo__label">{{ kindLabels[k] }}</span>
                        <span class="kyc-photo__hint">{{ hints[k].hint }}</span>
                        <button
                          type="button"
                          class="btn btn--secondary btn--sm"
                          (click)="file.click()"
                        >
                          {{ picked()[k] ? 'Changer' : 'Ajouter la photo' }}
                        </button>
                      </div>
                    }
                  </div>
                </fieldset>

                @if (error(); as e) {
                  <p class="alert alert--error" role="alert">{{ e }}</p>
                }
                <div class="kyc-actions">
                  <button
                    type="submit"
                    class="btn btn--primary"
                    [disabled]="saving()"
                    [attr.aria-busy]="saving() || null"
                    data-submit
                  >
                    @if (saving()) {
                      <kp-spinner />
                    }
                    {{ complement() ? 'Envoyer le complément' : 'Envoyer mon dossier' }}
                  </button>
                </div>
              </form>
            }
          </div>

          <aside class="page-split__side">
            <section class="card kyc-tips">
              <h2 class="card__title">Pour un dossier accepté du premier coup</h2>
              <ul>
                <li>Une pièce en cours de validité : carte d’électeur, passeport ou permis.</li>
                <li>La pièce entière dans le cadre, sans reflet ni doigt sur le texte.</li>
                <li>Un selfie net, de face, à la lumière du jour.</li>
                <li>Photos JPEG, PNG ou WebP ; elles sont réduites avant l’envoi.</li>
              </ul>
              <p class="kyc-hint">
                Vos photos ne servent qu’à vérifier votre identité. Seule l’équipe KinPay Cash les
                voit.
              </p>
            </section>
            <a class="btn btn--secondary" [routerLink]="home() + '/profil'">Retour au profil</a>
          </aside>
        </div>
      }
    </div>
  `,
  styles: `
    .kyc-status {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .kyc-levels {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .kyc-levels__step {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 13.5px;
      font-weight: 600;
      color: var(--text-muted);
    }
    .kyc-levels__step + .kyc-levels__step::before {
      content: '';
      width: 28px;
      height: 2px;
      border-radius: 2px;
      background: var(--border);
    }
    .kyc-levels__step--done {
      color: var(--text);
    }
    .kyc-levels__dot {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      font-size: 12.5px;
      background: var(--bg);
      border: 2px solid var(--border);
    }
    .kyc-levels__step--done .kyc-levels__dot {
      color: #fff;
      background: var(--primary);
      border-color: var(--primary);
    }
    .kyc-banner {
      display: flex;
      gap: 12px;
      align-items: flex-start;
      padding: 14px 16px;
      border-radius: 14px;
      font-size: 14px;
      line-height: 1.5;
    }
    .kyc-banner p {
      margin: 2px 0 0;
    }
    .kyc-banner--info {
      color: var(--primary-hover);
      background: var(--primary-soft);
    }
    .kyc-banner--warning {
      color: var(--warning-text);
      background: var(--warning-bg);
    }
    .kyc-banner--error {
      color: var(--danger-text);
      background: var(--danger-bg);
    }
    .kyc-banner--success {
      color: var(--success-text);
      background: var(--success-bg);
    }
    .kyc-form {
      display: flex;
      flex-direction: column;
      gap: 24px;
    }
    .kyc-section {
      margin: 0;
      padding: 0;
      border: 0;
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: 0;
    }
    .kyc-section__title {
      padding: 0;
      margin-bottom: 4px;
      font-size: 16px;
      font-weight: 700;
    }
    .kyc-hint {
      margin: 0;
      font-size: 13px;
      color: var(--text-muted);
    }
    .kyc-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 14px;
    }
    .kyc-choices {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 12px;
    }
    .kyc-choice {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 14px 16px;
      border: 2px solid var(--border);
      border-radius: 14px;
      cursor: pointer;
    }
    .kyc-choice input {
      position: absolute;
      opacity: 0;
    }
    .kyc-choice:focus-within {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .kyc-choice--on {
      border-color: var(--primary);
      background: var(--primary-soft);
    }
    .kyc-choice__title {
      font-weight: 700;
    }
    .kyc-choice__text {
      font-size: 13px;
      color: var(--text-muted);
    }
    .kyc-photos {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
      gap: 12px;
    }
    .kyc-photo {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 6px;
      padding: 16px 12px;
      border: 2px dashed var(--border);
      border-radius: 14px;
    }
    .kyc-photo--missing {
      border-color: var(--danger-text);
    }
    .kyc-photo__input {
      display: none;
    }
    .kyc-photo__icon {
      width: 56px;
      height: 56px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      color: var(--primary);
      background: var(--primary-soft);
    }
    .kyc-photo__preview {
      width: 100%;
      height: 110px;
      object-fit: cover;
      border-radius: 10px;
    }
    .kyc-photo__label {
      font-weight: 700;
    }
    .kyc-photo__hint {
      font-size: 12.5px;
      color: var(--text-muted);
      flex: 1;
    }
    .kyc-actions {
      display: flex;
      justify-content: flex-end;
    }
    .kyc-tips ul {
      margin: 12px 0;
      padding-left: 18px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      font-size: 14px;
      line-height: 1.45;
    }
  `,
})
export class SpaceKycPage implements OnInit {
  private readonly api = inject(SpaceApiService);
  private readonly store = inject(SpaceStore);
  private readonly snackbar = inject(SnackbarService);

  readonly home = this.store.home;
  readonly idTypes = ID_TYPES;
  readonly idTypeLabels = ID_TYPE_LABELS;
  readonly kindLabels = KYC_DOCUMENT_KIND_LABELS;
  readonly hints = PHOTO_HINTS;
  readonly levelText = LEVEL_TEXT;
  readonly accept = KYC_DOCUMENT_TYPES.join(',');
  readonly today = new Date().toISOString().slice(0, 10);

  readonly view = signal<SpaceKycDto | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);

  readonly level = signal<1 | 2>(2);
  readonly idType = signal<IdType>('VOTER_CARD');
  readonly idNumber = signal('');
  readonly birthDate = signal('');
  readonly picked = signal<Partial<Record<KycDocumentKind, Picked>>>({});
  readonly submitted = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  /** Un complément a été demandé : seules les photos à remplacer sont envoyées. */
  readonly complement = computed(() => this.view()?.submission?.status === 'INFO_REQUESTED');

  readonly state = computed(() => {
    const v = this.view();
    const s = v?.submission;
    if (!v) return 'new';
    if (s?.status === 'PENDING') return 'pending';
    if (s?.status === 'INFO_REQUESTED') return 'info';
    if (s?.status === 'REJECTED') return 'rejected';
    if (v.levels.length === 0) return 'verified';
    if (v.kycLevel > 0) return 'upgrade';
    return 'new';
  });

  readonly idNumberError = computed(() =>
    ID_NUMBER.test(this.idNumber().replace(/[\s-]/g, '').toUpperCase())
      ? null
      : 'Numéro de pièce : 4 à 30 lettres ou chiffres.',
  );

  readonly missing = computed(() => {
    const v = this.view();
    if (!v || this.complement()) return [];
    return v.requiredDocuments.filter((k) => !this.picked()[k]);
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.clearPhotos());
  }

  ngOnInit(): void {
    void this.load();
  }

  date(iso: string): string {
    return formatDate(iso);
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
    const v = this.view();
    if (!v || this.saving()) return;
    this.submitted.set(true);
    this.error.set(null);
    if (this.idNumberError()) {
      this.error.set(this.idNumberError());
      return;
    }
    if (v.birthDateRequired && !this.birthDate()) {
      this.error.set('Indiquez votre date de naissance.');
      return;
    }
    if (this.missing().length) {
      this.error.set(
        `Il manque : ${this.missing()
          .map((k) => KYC_DOCUMENT_KIND_LABELS[k].toLowerCase())
          .join(', ')}.`,
      );
      return;
    }
    const chosen = Object.entries(this.picked()) as [KycDocumentKind, Picked][];
    if (chosen.length === 0) {
      this.error.set('Ajoutez au moins une photo à remplacer.');
      return;
    }
    const requestedLevel =
      this.complement() && v.submission
        ? (v.submission.requestedLevel as 1 | 2)
        : v.levels.length > 1
          ? this.level()
          : v.levels[0]!;
    this.saving.set(true);
    try {
      const documents = [];
      for (const [kind, p] of chosen) {
        const photo = await downscaleImage(p.file, 2000, 0.9);
        if (photo.size > KYC_DOCUMENT_MAX_BYTES) {
          this.error.set(`${KYC_DOCUMENT_KIND_LABELS[kind]} trop lourde : 3 Mo au plus.`);
          return;
        }
        documents.push({
          kind,
          mimeType: photo.type as (typeof KYC_DOCUMENT_TYPES)[number],
          data: await toBase64(photo),
        });
      }
      const next = await this.api.submitKyc({
        requestedLevel,
        idType: this.idType(),
        idNumber: this.idNumber(),
        documents,
        ...(v.birthDateRequired ? { birthDate: this.birthDate() } : {}),
      });
      this.snackbar.success(
        this.complement()
          ? 'Complément envoyé : votre dossier est de nouveau en examen.'
          : 'Dossier envoyé : notre équipe va l’examiner.',
      );
      this.reset();
      this.view.set(next);
    } catch (err) {
      const e = toApiError(err);
      this.error.set(Object.values(e.fields)[0] ?? e.message);
    } finally {
      this.saving.set(false);
    }
  }

  private async load(): Promise<void> {
    try {
      const v = await this.api.kyc();
      this.view.set(v);
      if (v.levels.length) this.level.set(v.levels[v.levels.length - 1]!);
      if (v.submission?.status === 'INFO_REQUESTED') this.idType.set(v.submission.idType);
    } catch (err) {
      this.loadError.set(toApiError(err).message);
    } finally {
      this.loading.set(false);
    }
  }

  private reset(): void {
    this.clearPhotos();
    this.picked.set({});
    this.idNumber.set('');
    this.submitted.set(false);
  }

  private clearPhotos(): void {
    for (const p of Object.values(this.picked())) if (p) URL.revokeObjectURL(p.preview);
  }
}
