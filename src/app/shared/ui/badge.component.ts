import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type BadgeVariant = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

/** Badge de statut (vert, orange, rouge, gris, bleu) — design/DESIGN.md. */
@Component({
  selector: 'kp-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="badge" [class]="'badge badge--' + variant()"><ng-content /></span>`,
  styles: `
    :host {
      display: inline-flex;
    }
    .badge {
      display: inline-block;
      border-radius: var(--radius-pill);
      padding: 3px 10px;
      font-size: 12px;
      font-weight: 600;
      line-height: 1.5;
      white-space: nowrap;
    }
    .badge--success {
      background: var(--success-bg);
      color: var(--success-text);
    }
    .badge--warning {
      background: var(--warning-bg);
      color: var(--warning-text);
    }
    .badge--danger {
      background: var(--danger-bg);
      color: var(--danger-text);
    }
    .badge--neutral {
      background: var(--divider);
      color: var(--text-body);
    }
    .badge--info {
      background: var(--primary-soft);
      color: var(--primary-hover);
    }
  `,
})
export class BadgeComponent {
  readonly variant = input<BadgeVariant>('neutral');
}
