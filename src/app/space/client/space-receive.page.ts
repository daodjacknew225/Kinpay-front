import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { create } from 'qrcode';
import { formatPhone } from '../../domain';
import { SPACE_PATHS, SpaceStore } from '../../core/space/space.store';
import { IconComponent } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { SnackbarService } from '../../shared/ui/snackbar.service';

/** Marge blanche autour du QR code, en modules (4 selon la norme). */
const QUIET_ZONE = 4;

/** Lien d'envoi vers un client : l'écran « Envoyer » s'ouvre avec son numéro prérempli. */
export function sendLink(origin: string, phone: string): string {
  return `${origin}${SPACE_PATHS.CLIENT}/envoyer?to=${encodeURIComponent(phone)}`;
}

/** Dessin SVG d'un QR code : un chemin noir, un carré par module foncé. */
export function qrPath(text: string): { size: number; path: string } {
  const { modules } = create(text, { errorCorrectionLevel: 'M' });
  const parts: string[] = [];
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(row, col)) parts.push(`M${col + QUIET_ZONE} ${row + QUIET_ZONE}h1v1h-1z`);
    }
  }
  return { size: modules.size + 2 * QUIET_ZONE, path: parts.join('') };
}

/**
 * Recevoir de l'argent (D44) : le numéro KinPay du client et un QR code. Scanné avec l'appareil
 * photo d'un téléphone, le QR code ouvre l'écran « Envoyer » avec ce numéro prérempli.
 */
@Component({
  selector: 'kp-space-receive-page',
  imports: [IconComponent, PageHeaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kp-page-header
      icon="qr"
      title="Recevoir de l’argent"
      subtitle="Donnez votre numéro ou faites scanner votre QR code."
    />

    <div class="page-body">
      <div class="page-split">
        <section class="card sr" aria-labelledby="sr-title">
          <h2 class="card__title sr__title" id="sr-title">Mon QR code KinPay Cash</h2>

          @if (qr(); as q) {
            <figure class="sr__qr">
              <svg
                [attr.viewBox]="'0 0 ' + q.size + ' ' + q.size"
                role="img"
                [attr.aria-label]="'QR code pour envoyer de l’argent à ' + name()"
                shape-rendering="crispEdges"
              >
                <rect [attr.width]="q.size" [attr.height]="q.size" fill="#ffffff" />
                <path [attr.d]="q.path" fill="#0b1f44" />
              </svg>
              <figcaption>
                <strong>{{ name() }}</strong>
                <span class="tabular">{{ phone() }}</span>
              </figcaption>
            </figure>
          }

          <div class="sr__actions">
            <button type="button" class="btn btn--primary" (click)="share()">
              <kp-icon name="share" [size]="18" />
              Partager
            </button>
            <button type="button" class="btn btn--secondary" (click)="copyPhone()">
              <kp-icon name="copy" [size]="18" />
              Copier mon numéro
            </button>
          </div>
        </section>

        <aside class="page-split__side" aria-label="Mode d’emploi">
          <section class="card">
            <h2 class="card__title sr__side-title">Comment ça marche</h2>
            <ol class="sr__steps">
              <li>
                <strong>Partagez votre numéro ou votre QR code</strong>
                <span>Par message, ou en montrant cet écran.</span>
              </li>
              <li>
                <strong>La personne scanne le QR code</strong>
                <span
                  >Avec l’appareil photo de son téléphone : son écran « Envoyer » s’ouvre avec votre
                  numéro déjà rempli.</span
                >
              </li>
              <li>
                <strong>Elle saisit le montant et son code PIN</strong>
                <span>L’argent arrive aussitôt sur votre solde, sans frais pour vous.</span>
              </li>
            </ol>
            <p class="sr__note">
              Seuls les clients KinPay Cash peuvent vous envoyer de l’argent ainsi.
            </p>
          </section>
        </aside>
      </div>
    </div>
  `,
  styles: `
    .tabular {
      font-variant-numeric: tabular-nums;
    }
    .sr {
      text-align: center;
      padding-top: 28px;
      padding-bottom: 28px;
    }
    .sr__title {
      margin-bottom: 20px;
    }
    .sr__side-title {
      margin-bottom: 14px;
    }
    .sr__steps {
      margin: 0;
      padding: 0;
      list-style: none;
      counter-reset: step;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .sr__steps li {
      counter-increment: step;
      position: relative;
      padding-left: 40px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-size: 13.5px;
      color: var(--text-muted);
      line-height: 1.45;
    }
    .sr__steps li::before {
      content: counter(step);
      position: absolute;
      left: 0;
      top: 0;
      width: 28px;
      height: 28px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      font-size: 13px;
      color: var(--primary-hover);
      background: var(--primary-soft);
    }
    .sr__steps strong {
      color: var(--text);
      font-size: 14px;
    }
    .sr__qr {
      margin: 0 auto 20px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
    }
    .sr__qr svg {
      width: 240px;
      height: 240px;
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 6px;
      background: #ffffff;
    }
    .sr__qr figcaption {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .sr__qr figcaption span {
      font-size: 18px;
      font-weight: 600;
      color: var(--text-body);
    }
    .sr__actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 10px;
    }
    .sr__note {
      margin-top: 16px;
      font-size: 12.5px;
      color: var(--text-muted);
    }
  `,
})
export class SpaceReceivePage {
  private readonly store = inject(SpaceStore);
  private readonly snackbar = inject(SnackbarService);

  readonly name = computed(() => this.store.me()?.displayName ?? '');
  readonly phone = computed(() => formatPhone(this.store.me()?.phone ?? ''));
  readonly link = computed(() => {
    const me = this.store.me();
    return me ? sendLink(globalThis.location.origin, me.phone) : '';
  });
  readonly qr = computed(() => (this.link() ? qrPath(this.link()) : null));

  async copyPhone(): Promise<void> {
    await this.copy(this.phone(), 'Numéro copié.');
  }

  async share(): Promise<void> {
    const text = `Envoyez-moi de l’argent sur KinPay Cash : ${this.phone()}`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'KinPay Cash', text, url: this.link() });
        return;
      } catch (err) {
        // Partage annulé par l'utilisateur : rien à faire
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    await this.copy(`${text}\n${this.link()}`, 'Lien d’envoi copié : collez-le dans un message.');
  }

  private async copy(value: string, done: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      this.snackbar.success(done);
    } catch {
      this.snackbar.error('Copie impossible sur cet appareil.');
    }
  }
}
