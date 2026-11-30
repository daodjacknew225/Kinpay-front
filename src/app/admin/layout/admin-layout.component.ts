import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AdminSidebarComponent } from './admin-sidebar.component';

/**
 * Gabarit de la console : menu latéral + zone de contenu.
 * Même mécanique que les maquettes (flex-wrap) : sur mobile, le menu passe au-dessus du contenu.
 */
@Component({
  selector: 'kp-admin-layout',
  imports: [RouterOutlet, AdminSidebarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="admin-shell">
      <kp-admin-sidebar />
      <main class="admin-main" id="contenu">
        <router-outlet />
      </main>
    </div>
  `,
  styles: `
    .admin-shell {
      min-height: 100vh;
      display: flex;
      flex-wrap: wrap;
      background: var(--bg);
    }
    .admin-main {
      flex: 999 1 560px;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
  `,
})
export class AdminLayoutComponent {}
