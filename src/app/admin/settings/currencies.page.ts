import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { CurrencyDto } from '../../domain';
import { AdminApi } from '../../core/api/admin-api.service';
import { toApiError } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { SpinnerComponent } from '../../shared/ui/spinner.component';
import { CurrencyDialog } from './currency.dialog';
import type { CurrencyDialogData } from './currency.dialog';

/**
 * /admin/parametres — « Devises » : la liste des devises en cartes, avec l'ajout et la modification
 * (nom, symbole, état). Taux, frais, plafonds KYC et modules sont retirés de l'écran pour l'instant (D27).
 */
@Component({
  selector: 'kp-currencies-page',
  imports: [PageHeaderComponent, BadgeComponent, IconComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './currencies.page.html',
  styleUrl: './currencies.page.scss',
})
export class CurrenciesPage {
  private readonly api = inject(AdminApi);
  private readonly dialog = inject(Dialog);
  private readonly store = inject(AuthStore);

  readonly currencies = signal<CurrencyDto[]>([]);
  readonly loading = signal(true);
  readonly message = signal<{ kind: 'success' | 'error'; text: string } | null>(null);

  readonly canEdit = computed(() => this.store.can('CURRENCIES', 'EDIT'));
  readonly summary = computed(() => {
    const list = this.currencies();
    if (list.length === 0) return '';
    const active = list.filter((c) => c.isActive).length;
    const total = list.length === 1 ? '1 devise' : `${list.length} devises`;
    return `${total} · ${active === 1 ? '1 active' : `${active} actives`}`;
  });

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      this.currencies.set((await this.api.settings()).currencies ?? []);
    } catch (err) {
      this.message.set({ kind: 'error', text: toApiError(err).message });
    } finally {
      this.loading.set(false);
    }
  }

  add(): Promise<void> {
    return this.openDialog({ mode: 'create' });
  }

  edit(currency: CurrencyDto): Promise<void> {
    return this.openDialog({ mode: 'edit', currency });
  }

  private async openDialog(data: CurrencyDialogData): Promise<void> {
    const ref = this.dialog.open<string, CurrencyDialogData>(CurrencyDialog, {
      data,
      panelClass: 'kp-dialog-panel',
      ariaLabelledBy: 'currency-title',
    });
    const result = await firstValueFrom(ref.closed);
    if (!result) return;
    this.message.set({ kind: 'success', text: result });
    await this.load();
  }
}
