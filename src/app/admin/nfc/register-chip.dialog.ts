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
import { formatNfcUid, formatPhone, normalizeNfcUid } from '../../domain';
import type { AccountListItemDto } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { DialogShellComponent } from '../../shared/ui/dialog-shell.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { nfcUidError } from './nfc-display';

export interface RegisterChipData {
  /** Client déjà choisi (depuis sa fiche) ; sinon, recherche dans la fenêtre. */
  account?: { id: string; displayName: string; phone: string };
}

interface ClientChoice {
  id: string;
  displayName: string;
  phone: string;
  photoUrl: string | null;
}

const SEARCH_DELAY_MS = 300;

/** « Enregistrer une puce NFC » : client, identifiant (vérifié et unique), libellé facultatif (D34). */
@Component({
  selector: 'kp-register-chip-dialog',
  imports: [FormsModule, DialogShellComponent, SpinnerComponent, AvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="dialog-form" (ngSubmit)="submit()" novalidate>
      <kp-dialog-shell
        titleId="register-chip-title"
        title="Enregistrer une puce NFC"
        subtitle="La puce est associée au client et active dès l'enregistrement. Un identifiant ne peut appartenir qu'à une seule puce."
        icon="check"
      >
        <!-- Client -->
        <div class="field">
          <span class="field__label" id="rc-client-label">Client</span>
          @if (client(); as c) {
            <div class="rc__client">
              <kp-avatar [src]="c.photoUrl" [name]="c.displayName" [size]="36" />
              <span class="rc__client-text">
                <strong>{{ c.displayName }}</strong>
                <span class="muted">{{ formatPhone(c.phone) }}</span>
              </span>
              @if (!data.account) {
                <button type="button" class="link-button" (click)="clearClient()">Changer</button>
              }
            </div>
          } @else {
            <input
              id="rc-search"
              type="search"
              class="input"
              placeholder="Nom ou téléphone du client…"
              autocomplete="off"
              cdkFocusInitial
              aria-labelledby="rc-client-label"
              aria-describedby="rc-search-hint"
              [attr.aria-invalid]="submitted() && !client() ? true : null"
              [ngModel]="query()"
              (ngModelChange)="onSearch($event)"
              name="q"
            />
            <span class="field__hint" id="rc-search-hint">
              @if (searching()) {
                Recherche…
              } @else if (searchError()) {
                {{ searchError() }}
              } @else if (query().trim().length >= 2 && results().length === 0) {
                Aucun client trouvé.
              } @else {
                Comptes clients seulement.
              }
            </span>
            @if (results().length) {
              <ul class="rc__results" aria-label="Clients trouvés">
                @for (r of results(); track r.id) {
                  <li>
                    <button type="button" class="rc__result" (click)="pick(r)">
                      <kp-avatar [src]="r.photoUrl" [name]="r.displayName" [size]="32" />
                      <span class="rc__client-text">
                        <strong>{{ r.displayName }}</strong>
                        <span class="muted">{{ formatPhone(r.phone) }}</span>
                      </span>
                    </button>
                  </li>
                }
              </ul>
            }
          }
        </div>

        <!-- Identifiant -->
        <div class="dialog-row">
          <div class="field dialog-row__wide">
            <label for="rc-uid" class="field__label">Identifiant NFC (UID)</label>
            <input
              id="rc-uid"
              name="uid"
              class="input rc__uid"
              autocomplete="off"
              spellcheck="false"
              placeholder="04:A2:3B:1C:5D:6E:80"
              [attr.aria-invalid]="uidShownError() ? true : null"
              aria-describedby="rc-uid-hint"
              [ngModel]="uid()"
              (ngModelChange)="uid.set($event)"
            />
            @if (uidShownError(); as e) {
              <span class="field__error" id="rc-uid-hint">{{ e }}</span>
            } @else {
              <span class="field__hint" id="rc-uid-hint">{{ uidHint() }}</span>
            }
          </div>
          <div class="field">
            <label for="rc-label" class="field__label">Libellé (facultatif)</label>
            <input
              id="rc-label"
              name="label"
              class="input"
              maxlength="40"
              autocomplete="off"
              placeholder="Carte, bracelet…"
              [ngModel]="label()"
              (ngModelChange)="label.set($event)"
            />
          </div>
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
            {{ saving() ? 'Enregistrement…' : 'Enregistrer la puce' }}
          </button>
        </ng-container>
      </kp-dialog-shell>
    </form>
  `,
  styles: `
    .rc__client {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 12px;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--bg);
    }
    .rc__client-text {
      flex: 1;
      display: flex;
      flex-direction: column;
      min-width: 0;
      font-size: 14px;
      text-align: left;
    }
    .rc__client-text .muted {
      font-size: 12px;
    }
    .rc__results {
      list-style: none;
      margin: 0;
      padding: 4px;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      max-height: 220px;
      overflow-y: auto;
    }
    .rc__result {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px;
      border: 0;
      border-radius: 6px;
      background: none;
      font: inherit;
      cursor: pointer;
    }
    .rc__result:hover,
    .rc__result:focus-visible {
      background: var(--primary-soft);
      outline: none;
    }
    .rc__uid {
      font-family: ui-monospace, 'SFMono-Regular', Consolas, monospace;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
  `,
})
export class RegisterChipDialog {
  readonly ref = inject<DialogRef<string>>(DialogRef);
  readonly data = inject<RegisterChipData>(DIALOG_DATA);
  private readonly api = inject(AdminApi);
  private readonly snackbar = inject(SnackbarService);
  readonly formatPhone = formatPhone;

  readonly client = signal<ClientChoice | null>(
    this.data.account ? { ...this.data.account, photoUrl: null } : null,
  );
  readonly query = signal('');
  readonly results = signal<ClientChoice[]>([]);
  readonly searching = signal(false);
  readonly searchError = signal<string | null>(null);
  readonly uid = signal('');
  readonly label = signal('');
  readonly submitted = signal(false);
  readonly saving = signal(false);

  readonly uidError = computed(() => nfcUidError(this.uid()));
  /** Erreur affichée : après une saisie complète ou à l'envoi. */
  readonly uidShownError = computed(() =>
    this.submitted() || normalizeNfcUid(this.uid()).length >= 8 ? this.uidError() : null,
  );
  readonly uidHint = computed(() => {
    const uid = normalizeNfcUid(this.uid());
    return uid && !this.uidError()
      ? `Sera enregistré : ${formatNfcUid(uid)}`
      : 'Lu sur la puce : 8, 14 ou 20 caractères hexadécimaux, séparateurs facultatifs.';
  });

  private searchTimer: ReturnType<typeof setTimeout> | undefined;
  private searchSeq = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));
  }

  onSearch(value: string): void {
    this.query.set(value);
    clearTimeout(this.searchTimer);
    if (value.trim().length < 2) {
      this.results.set([]);
      return;
    }
    this.searchTimer = setTimeout(() => void this.search(value.trim()), SEARCH_DELAY_MS);
  }

  private async search(q: string): Promise<void> {
    const seq = ++this.searchSeq;
    this.searching.set(true);
    this.searchError.set(null);
    try {
      const res = await this.api.accounts({ type: 'CLIENT', q, pageSize: 8 });
      if (seq !== this.searchSeq) return;
      this.results.set(res.items.map((a: AccountListItemDto) => ({ ...a })));
    } catch (err) {
      if (seq !== this.searchSeq) return;
      const e = toApiError(err);
      this.searchError.set(
        e.status === 403
          ? 'Recherche impossible : il faut aussi la permission « Comptes : voir ».'
          : e.message,
      );
    } finally {
      if (seq === this.searchSeq) this.searching.set(false);
    }
  }

  pick(c: ClientChoice): void {
    this.client.set(c);
    this.results.set([]);
    setTimeout(() => document.getElementById('rc-uid')?.focus());
  }

  clearClient(): void {
    this.client.set(null);
    this.query.set('');
  }

  async submit(): Promise<void> {
    this.submitted.set(true);
    const client = this.client();
    if (!client) {
      this.snackbar.error('Choisissez le client.');
      document.getElementById('rc-search')?.focus();
      return;
    }
    if (this.uidError()) {
      this.snackbar.error(this.uidError()!);
      document.getElementById('rc-uid')?.focus();
      return;
    }
    this.saving.set(true);
    try {
      const chip = await this.api.registerNfcChip({
        accountId: client.id,
        uid: normalizeNfcUid(this.uid()),
        label: this.label().trim() || undefined,
      });
      this.ref.close(`Puce ${formatNfcUid(chip.uid)} associée à ${client.displayName}.`);
    } catch (err) {
      this.snackbar.error(toApiError(err).message);
    } finally {
      this.saving.set(false);
    }
  }
}
