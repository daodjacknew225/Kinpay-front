import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { ACCOUNT_TYPE_PLURAL_LABELS, formatPhone } from '../../domain';
import type { AccountListItemDto, AccountType } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { SpinnerComponent } from '../../shared/ui/spinner.component';

const RESULTS = 6;
const SEARCH_DELAY_MS = 300;

/**
 * Recherche d'un compte (D42) : type (si plusieurs), nom, raison sociale ou téléphone.
 * `unavailable` grise un compte avec sa raison (ex. : agent bloqué ou de niveau KYC 1).
 */
@Component({
  selector: 'kp-account-picker',
  imports: [SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (types().length > 1) {
      <div class="chips" role="group" aria-label="Type de compte">
        @for (t of types(); track t) {
          <button
            type="button"
            class="chip"
            [class.is-selected]="type() === t"
            [attr.aria-pressed]="type() === t"
            (click)="setType(t)"
          >
            {{ typeLabels[t] }}
          </button>
        }
      </div>
    }
    <div class="field">
      <label [for]="inputId()" class="field__label">{{ label() }}</label>
      <input
        [id]="inputId()"
        type="search"
        class="input"
        autocomplete="off"
        placeholder="Nom, raison sociale ou téléphone…"
        [value]="q()"
        (input)="onSearch($any($event.target).value)"
      />
    </div>
    <ul class="ap__list" [attr.aria-busy]="loading()" [attr.aria-label]="label()">
      @for (a of results(); track a.id) {
        @let reason = unavailable()(a);
        <li>
          <button type="button" class="ap__item" [disabled]="!!reason" (click)="picked.emit(a)">
            <span class="ap__name">{{ a.displayName }}</span>
            <span class="muted ap__meta"
              >{{ phone(a.phone) }} · KYC {{ a.kycLevel }}{{ reason ? ' · ' + reason : '' }}</span
            >
          </button>
        </li>
      } @empty {
        <li class="muted ap__empty">
          @if (loading()) {
            <kp-spinner [size]="14" /> Recherche…
          } @else if (error(); as e) {
            {{ e }}
          } @else {
            Aucun compte trouvé.
          }
        </li>
      }
    </ul>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .ap__list {
      list-style: none;
      margin: 0;
      padding: 0;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      max-height: 260px;
      overflow-y: auto;
    }
    .ap__item {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 10px 12px;
      border: 0;
      border-bottom: 1px solid var(--divider);
      background: none;
      font: inherit;
      color: inherit;
      text-align: left;
      cursor: pointer;
    }
    .ap__item:hover:not(:disabled),
    .ap__item:focus-visible {
      background: var(--bg);
    }
    .ap__item:disabled {
      cursor: not-allowed;
      opacity: 0.6;
    }
    .ap__name {
      font-weight: 600;
    }
    .ap__meta,
    .ap__empty {
      font-size: 13px;
    }
    .ap__empty {
      padding: 12px;
    }
  `,
})
export class AccountPickerComponent {
  private readonly api = inject(AdminApi);

  readonly types = input.required<AccountType[]>();
  readonly label = input('Compte');
  readonly inputId = input('ap-search');
  readonly unavailable = input<(a: AccountListItemDto) => string | null>(() => null);
  readonly picked = output<AccountListItemDto>();

  readonly typeLabels = ACCOUNT_TYPE_PLURAL_LABELS;
  readonly phone = formatPhone;
  readonly type = signal<AccountType>('CLIENT');
  readonly q = signal('');
  readonly results = signal<AccountListItemDto[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  private timer: ReturnType<typeof setTimeout> | undefined;
  private seq = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
    // Premier type proposé, puis premiers comptes
    queueMicrotask(() => {
      this.type.set(this.types()[0] ?? 'CLIENT');
      void this.search();
    });
  }

  setType(t: AccountType): void {
    this.type.set(t);
    void this.search();
  }

  onSearch(value: string): void {
    this.q.set(value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.search(), SEARCH_DELAY_MS);
  }

  private async search(): Promise<void> {
    const seq = ++this.seq;
    this.loading.set(true);
    this.error.set(null);
    try {
      const res = await this.api.accounts({
        type: this.type(),
        q: this.q().trim() || undefined,
        pageSize: RESULTS,
      });
      if (seq === this.seq) this.results.set(res.items);
    } catch (err) {
      if (seq === this.seq) {
        this.results.set([]);
        this.error.set(toApiError(err).message);
      }
    } finally {
      if (seq === this.seq) this.loading.set(false);
    }
  }
}
