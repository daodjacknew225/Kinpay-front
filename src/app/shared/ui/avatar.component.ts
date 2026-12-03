import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

/**
 * Photo d'une personne, ou ses initiales sur fond bleu (D33).
 * `alt` vide : décoratif, le nom est toujours écrit à côté.
 */
@Component({
  selector: 'kp-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.--avatar-size.px]': 'size()' },
  template: `
    @if (src() && src() !== failedSrc()) {
      <img
        class="avatar avatar--photo"
        [src]="src()"
        [alt]="alt()"
        (error)="failedSrc.set(src())"
      />
    } @else {
      <span
        class="avatar"
        [attr.aria-hidden]="alt() ? null : 'true'"
        [attr.aria-label]="alt() || null"
        >{{ initials() }}</span
      >
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      width: var(--avatar-size);
      height: var(--avatar-size);
    }
    .avatar {
      width: 100%;
      height: 100%;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      background: linear-gradient(135deg, #3b7bf0 0%, var(--primary) 60%, #1747a8 100%);
      color: #fff;
      font-weight: 700;
      font-size: calc(var(--avatar-size) * 0.36);
      letter-spacing: 0.02em;
      box-shadow: 0 6px 16px rgba(29, 91, 214, 0.25);
    }
    .avatar--photo {
      object-fit: cover;
      background: var(--divider);
      box-shadow: 0 6px 16px rgba(11, 31, 68, 0.18);
    }
  `,
})
export class AvatarComponent {
  readonly src = input<string | null>(null);
  readonly name = input.required<string>();
  readonly size = input(48);
  /** Texte alternatif de la photo ; vide = décorative. */
  readonly alt = input('');

  readonly failedSrc = signal<string | null>(null);
  /** « Doe John » → « DJ » ; « Pharmacie Lumière » → « PL ». */
  readonly initials = computed(() =>
    this.name()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w.charAt(0).toLocaleUpperCase('fr'))
      .join(''),
  );
}
