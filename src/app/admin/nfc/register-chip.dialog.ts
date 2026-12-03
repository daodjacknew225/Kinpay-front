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
        <!-- Client : liste déroulante (avec recherche intégrée) -->
        <div class="field rc__field">
          <span class="field__label" id="rc-client-label">Client</span>
          @if (data.account; as c) {
            <div class="rc__client">
              <kp-avatar [name]="c.displayName" [size]="36" />
              <span class="rc__client-text">
                <strong>{{ c.displayName }}</strong>
                <span class="muted">{{ formatPhone(c.phone) }}</span>
              </span>
            </div>
          } @else {
            <button
              type="button"
              id="rc-client"
              class="select rc__trigger"
              role="combobox"
              aria-haspopup="listbox"
              aria-labelledby="rc-client-label rc-client"
              aria-controls="rc-listbox"
              [attr.aria-expanded]="open()"
              [attr.aria-invalid]="submitted() && !client() ? true : null"
              cdkFocusInitial
              (click)="toggle()"
              (keydown)="onTriggerKey($event)"
            >
              @if (client(); as c) {
                <kp-avatar [src]="c.photoUrl" [name]="c.displayName" [size]="26" />
                <span class="rc__trigger-text">
                  {{ c.displayName }} <span class="muted">· {{ formatPhone(c.phone) }}</span>
                </span>
              } @else {
                <span class="rc__trigger-text rc__placeholder">Choisir un client…</span>
              }
              <svg
                class="rc__chevron"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M6 9l6 6 6-6"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </button>

            @if (open()) {
              <div class="rc__panel">
                <input
                  id="rc-search"
                  type="search"
                  class="input rc__search"
                  placeholder="Filtrer : nom ou téléphone…"
                  autocomplete="off"
                  aria-label="Filtrer les clients"
                  aria-controls="rc-listbox"
                  [attr.aria-activedescendant]="activeId()"
                  [ngModel]="query()"
                  (ngModelChange)="onSearch($event)"
                  (keydown)="onListKey($event)"
                  name="q"
                />
                <ul id="rc-listbox" class="rc__list" role="listbox" aria-label="Clients">
                  @for (r of results(); track r.id; let i = $index) {
                    <li
                      class="rc__option"
                      role="option"
                      [id]="'rc-opt-' + i"
                      [class.is-active]="i === active()"
                      [attr.aria-selected]="client()?.id === r.id"
                      (mousedown)="$event.preventDefault()"
                      tabindex="-1"
                      (mouseenter)="active.set(i)"
                      (click)="pick(r)"
                      (keydown.enter)="pick(r)"
                    >
                      <kp-avatar [src]="r.photoUrl" [name]="r.displayName" [size]="30" />
                      <span class="rc__client-text">
                        <strong>{{ r.displayName }}</strong>
                        <span class="muted">{{ formatPhone(r.phone) }}</span>
                      </span>
                      @if (client()?.id === r.id) {
                        <span class="rc__check" aria-hidden="true">✓</span>
                      }
                    </li>
                  }
                </ul>
                <p class="rc__status" aria-live="polite">
                  @if (searching()) {
                    Chargement…
                  } @else if (searchError()) {
                    {{ searchError() }}
                  } @else if (results().length === 0) {
                    Aucun client trouvé.
                  } @else if (total() > results().length) {
                    {{ results().length }} premiers sur {{ total() }} : filtrez pour trouver un
                    client.
                  }
                </p>
              </div>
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
    .rc__field {
      position: relative;
    }
    .rc__trigger {
      display: flex;
      align-items: center;
      gap: 10px;
      text-align: left;
      cursor: pointer;
    }
    .rc__chevron {
      flex: none;
      color: var(--text-muted);
      transition: transform 0.15s;
    }
    .rc__trigger[aria-expanded='true'] .rc__chevron {
      transform: rotate(180deg);
    }
    .rc__trigger-text {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .rc__placeholder {
      color: var(--text-muted);
    }
    /* Dans le flux : la fenêtre s'agrandit, la liste n'est jamais coupée par son bord */
    .rc__panel {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      box-shadow: 0 12px 28px rgba(11, 31, 68, 0.18);
    }
    .rc__list {
      list-style: none;
      margin: 0;
      padding: 0;
      max-height: 240px;
      overflow-y: auto;
    }
    .rc__option {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px;
      border-radius: 6px;
      cursor: pointer;
    }
    .rc__option.is-active {
      background: var(--primary-soft);
    }
    .rc__check {
      color: var(--primary);
      font-weight: 700;
    }
    .rc__status {
      margin: 0;
      font-size: 12px;
      color: var(--text-muted);
    }
    .rc__status:empty {
      display: none;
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
  /** Liste déroulante ouverte. */
  readonly open = signal(false);
  readonly query = signal('');
  readonly results = signal<ClientChoice[]>([]);
  readonly total = signal(0);
  /** Option mise en évidence au clavier. */
  readonly active = signal(-1);
  readonly activeId = computed(() => (this.active() >= 0 ? `rc-opt-${this.active()}` : null));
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

  /** Ouvre la liste (clients chargés à l'ouverture, filtre vide) ou la ferme. */
  toggle(): void {
    if (this.open()) {
      this.close();
      return;
    }
    this.open.set(true);
    this.query.set('');
    void this.search('');
    setTimeout(() => document.getElementById('rc-search')?.focus());
  }

  private close(focusTrigger = true): void {
    this.open.set(false);
    this.active.set(-1);
    if (focusTrigger) setTimeout(() => document.getElementById('rc-client')?.focus());
  }

  onTriggerKey(event: KeyboardEvent): void {
    if ((event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') && !this.open()) {
      event.preventDefault();
      this.toggle();
    }
  }

  /** Clavier dans la recherche : flèches, Entrée pour choisir, Échap pour fermer. */
  onListKey(event: KeyboardEvent): void {
    const count = this.results().length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!count) return;
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const next = (this.active() + delta + count) % count;
      this.active.set(next);
      document.getElementById(`rc-opt-${next}`)?.scrollIntoView?.({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const choice = this.results()[this.active()] ?? (count === 1 ? this.results()[0] : undefined);
      if (choice) this.pick(choice);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close();
    }
  }

  onSearch(value: string): void {
    this.query.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => void this.search(value.trim()), SEARCH_DELAY_MS);
  }

  private async search(q: string): Promise<void> {
    const seq = ++this.searchSeq;
    this.searching.set(true);
    this.searchError.set(null);
    try {
      const res = await this.api.accounts({ type: 'CLIENT', q: q || undefined, pageSize: 50 });
      if (seq !== this.searchSeq) return;
      this.results.set(res.items.map((a: AccountListItemDto) => ({ ...a })));
      this.total.set(res.total);
      this.active.set(res.items.length ? 0 : -1);
    } catch (err) {
      if (seq !== this.searchSeq) return;
      const e = toApiError(err);
      this.results.set([]);
      this.searchError.set(
        e.status === 403
          ? 'Liste impossible : il faut aussi la permission « Comptes : voir ».'
          : e.message,
      );
    } finally {
      if (seq === this.searchSeq) this.searching.set(false);
    }
  }

  pick(c: ClientChoice): void {
    this.client.set(c);
    this.close(false);
    setTimeout(() => document.getElementById('rc-uid')?.focus());
  }

  async submit(): Promise<void> {
    this.submitted.set(true);
    const client = this.client();
    if (!client) {
      this.snackbar.error('Choisissez le client.');
      document.getElementById('rc-client')?.focus();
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
