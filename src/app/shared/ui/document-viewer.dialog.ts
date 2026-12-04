import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';

export interface ViewerDocument {
  /** ID_FRONT, ID_BACK, SELFIE, RCCM… : le selfie sert de référence pour la comparaison. */
  kind: string;
  label: string;
  url: string;
}

export interface DocumentViewerData {
  /** Titulaire du dossier, rappelé sous le nom du document. */
  owner: string;
  documents: ViewerDocument[];
  /** Document affiché à l'ouverture. */
  index: number;
  /** Liens neufs quand ceux du dossier ont expiré (liens signés de 5 minutes, D17). */
  reload?: () => Promise<ViewerDocument[]>;
}

/** Niveaux de zoom ; 1 = image entière dans la fenêtre. */
const ZOOMS = [1, 1.5, 2, 3, 4] as const;
/** Une petite image n'est pas agrandie au-delà de 3 fois pour tenir dans la fenêtre. */
const MAX_FIT = 3;
/** Marge autour de l'image dans sa zone. */
const PAD = 16;

/**
 * Visionneuse des pièces d'un dossier KYC (D37) : grand format, zoom, rotation, glisser pour se
 * déplacer, comparaison côte à côte avec le selfie, vignettes et clavier
 * (← →, + −, 0 pour ajuster, R pour pivoter, Échap pour fermer).
 */
@Component({
  selector: 'kp-document-viewer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'viewer', '(keydown)': 'onKey($event)' },
  template: `
    <header class="viewer__bar">
      <div class="viewer__titles">
        <h2 class="viewer__title" id="viewer-title">{{ current().label }}</h2>
        <p class="viewer__sub">{{ data.owner }} · {{ index() + 1 }} / {{ documents().length }}</p>
      </div>

      <div class="viewer__tools" role="toolbar" aria-label="Outils de la visionneuse">
        <button
          type="button"
          class="viewer__tool"
          aria-label="Dézoomer"
          title="Dézoomer (−)"
          [disabled]="zoomStep() === 0"
          (click)="zoomOut()"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
        </button>
        <span class="viewer__zoom" aria-live="polite">{{ zoomLabel() }}</span>
        <button
          type="button"
          class="viewer__tool"
          aria-label="Zoomer"
          title="Zoomer (+)"
          [disabled]="zoomStep() === zooms.length - 1"
          (click)="zoomIn()"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        </button>
        <button
          type="button"
          class="viewer__tool"
          aria-label="Image entière"
          title="Image entière (0)"
          [disabled]="zoomStep() === 0"
          (click)="fit()"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
          </svg>
        </button>
        <button
          type="button"
          class="viewer__tool"
          aria-label="Pivoter d'un quart de tour"
          title="Pivoter (R)"
          (click)="rotate()"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
          </svg>
        </button>
        @if (canCompare()) {
          <button
            type="button"
            class="viewer__tool viewer__tool--text"
            [attr.aria-pressed]="compare()"
            (click)="compare.set(!compare())"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 5h7v14H3zM14 5h7v14h-7z" />
            </svg>
            Comparer avec le selfie
          </button>
        }
        <a
          class="viewer__tool"
          [href]="current().url"
          target="_blank"
          rel="noopener"
          aria-label="Ouvrir l'image dans un nouvel onglet"
          title="Nouvel onglet"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5" />
          </svg>
        </a>
      </div>

      <button
        type="button"
        class="viewer__tool viewer__close"
        aria-label="Fermer la visionneuse"
        (click)="ref.close()"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </header>

    <div class="viewer__body">
      @if (documents().length > 1) {
        <button
          type="button"
          class="viewer__nav viewer__nav--prev"
          aria-label="Document précédent"
          [disabled]="index() === 0"
          (click)="go(index() - 1)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
      }

      <div class="viewer__stage" [class.is-compare]="compare() && canCompare()">
        <figure class="viewer__pane">
          <div
            #stage
            class="viewer__scroll"
            [class.is-zoomed]="zoomStep() > 0"
            [class.is-panning]="panning()"
            (pointerdown)="startPan($event)"
            (pointermove)="pan($event)"
            (pointerup)="endPan()"
            (pointercancel)="endPan()"
          >
            @if (failed()) {
              <div class="viewer__error" role="alert">
                <p>Image indisponible : le lien sécurisé a peut-être expiré.</p>
                @if (data.reload) {
                  <button
                    type="button"
                    class="btn btn--secondary btn--sm"
                    [disabled]="reloading()"
                    (click)="reload()"
                  >
                    {{ reloading() ? 'Rechargement…' : 'Recharger les images' }}
                  </button>
                }
              </div>
            } @else {
              <div
                class="viewer__canvas"
                [class.is-ready]="size()"
                [style.width.px]="size()?.boxW"
                [style.height.px]="size()?.boxH"
              >
                <img
                  [src]="current().url"
                  [alt]="current().label"
                  draggable="false"
                  [style.width.px]="size()?.imgW"
                  [style.height.px]="size()?.imgH"
                  [style.transform]="'translate(-50%, -50%) rotate(' + rotation() + 'deg)'"
                  (load)="onLoad($event)"
                  (error)="failed.set(true)"
                />
              </div>
            }
          </div>
          @if (compare() && canCompare()) {
            <figcaption class="viewer__caption">{{ current().label }}</figcaption>
          }
        </figure>

        @if (compare() && canCompare()) {
          @if (selfie(); as s) {
            <figure class="viewer__pane viewer__pane--ref">
              <div class="viewer__scroll viewer__scroll--fit">
                <img [src]="s.url" [alt]="s.label" draggable="false" (error)="failed.set(true)" />
              </div>
              <figcaption class="viewer__caption">{{ s.label }} (référence)</figcaption>
            </figure>
          }
        }
      </div>

      @if (documents().length > 1) {
        <button
          type="button"
          class="viewer__nav viewer__nav--next"
          aria-label="Document suivant"
          [disabled]="index() === documents().length - 1"
          (click)="go(index() + 1)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
        </button>
      }
    </div>

    @if (documents().length > 1) {
      <nav class="viewer__thumbs" aria-label="Documents du dossier">
        @for (d of documents(); track d.kind + d.url; let i = $index) {
          <button
            type="button"
            class="viewer__thumb"
            [attr.aria-current]="i === index() ? 'true' : null"
            [attr.aria-label]="d.label"
            (click)="go(i)"
          >
            <img [src]="d.url" alt="" draggable="false" />
            <span>{{ d.label }}</span>
          </button>
        }
      </nav>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      height: 100%;
      min-height: 0;
      background: #0b1f44;
      color: #fff;
    }

    svg {
      width: 18px;
      height: 18px;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }

    .viewer__bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px 16px;
      padding: 12px 16px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.12);
    }

    .viewer__titles {
      flex: 1 1 200px;
      min-width: 0;
    }

    .viewer__title {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
    }

    .viewer__sub {
      margin: 2px 0 0;
      font-size: 12px;
      color: rgba(255, 255, 255, 0.7);
    }

    .viewer__tools {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }

    .viewer__tool {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      min-width: 36px;
      height: 36px;
      padding: 0 9px;
      border: 1px solid rgba(255, 255, 255, 0.16);
      border-radius: 10px;
      background: rgba(255, 255, 255, 0.08);
      color: #fff;
      font: inherit;
      font-size: 13px;
      text-decoration: none;
      cursor: pointer;

      &:hover:not(:disabled) {
        background: rgba(255, 255, 255, 0.18);
      }

      &:disabled {
        opacity: 0.4;
        cursor: default;
      }

      &:focus-visible {
        outline: 2px solid #8fb4ff;
        outline-offset: 2px;
      }

      &[aria-pressed='true'] {
        background: #1d5bd6;
        border-color: #1d5bd6;
      }
    }

    .viewer__zoom {
      min-width: 52px;
      text-align: center;
      font-size: 13px;
      font-variant-numeric: tabular-nums;
    }

    .viewer__body {
      position: relative;
      flex: 1;
      display: flex;
      min-height: 0;
    }

    .viewer__stage {
      flex: 1;
      display: flex;
      gap: 12px;
      padding: 12px 64px;
      min-width: 0;
      min-height: 0;
    }

    .viewer__pane {
      flex: 1;
      min-width: 0;
      margin: 0;
      display: flex;
      flex-direction: column;
      border-radius: 12px;
      background: rgba(0, 0, 0, 0.28);
      overflow: hidden;
    }

    .viewer__scroll {
      flex: 1;
      display: flex;
      min-height: 0;
      overflow: auto;
      touch-action: none;

      &.is-zoomed {
        cursor: grab;
      }

      &.is-panning {
        cursor: grabbing;
      }
    }

    .viewer__scroll--fit {
      align-items: center;
      justify-content: center;
      padding: 16px;

      img {
        max-width: 100%;
        max-height: 100%;
        object-fit: contain;
      }
    }

    .viewer__canvas {
      position: relative;
      flex: none;
      margin: auto;
      visibility: hidden;

      &.is-ready {
        visibility: visible;
      }

      img {
        position: absolute;
        left: 50%;
        top: 50%;
        max-width: none;
        user-select: none;
        transition: transform 0.15s ease-out;
      }
    }

    .viewer__caption {
      padding: 6px 12px;
      font-size: 12px;
      color: rgba(255, 255, 255, 0.8);
      background: rgba(0, 0, 0, 0.25);
    }

    .viewer__error {
      margin: auto;
      padding: 24px;
      max-width: 360px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;

      p {
        margin: 0;
      }
    }

    .viewer__nav {
      position: absolute;
      top: 50%;
      z-index: 1;
      width: 44px;
      height: 44px;
      margin-top: -22px;
      display: flex;
      align-items: center;
      justify-content: center;
      border: 0;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.14);
      color: #fff;
      cursor: pointer;

      &:hover:not(:disabled) {
        background: rgba(255, 255, 255, 0.26);
      }

      &:disabled {
        opacity: 0.3;
        cursor: default;
      }

      &:focus-visible {
        outline: 2px solid #8fb4ff;
        outline-offset: 2px;
      }

      &--prev {
        left: 12px;
      }

      &--next {
        right: 12px;
      }
    }

    .viewer__thumbs {
      display: flex;
      gap: 10px;
      padding: 10px 16px 14px;
      overflow-x: auto;
      border-top: 1px solid rgba(255, 255, 255, 0.12);
    }

    .viewer__thumb {
      flex: none;
      display: flex;
      flex-direction: column;
      gap: 4px;
      width: 96px;
      padding: 4px;
      border: 2px solid transparent;
      border-radius: 10px;
      background: rgba(255, 255, 255, 0.06);
      color: rgba(255, 255, 255, 0.85);
      font: inherit;
      font-size: 11px;
      cursor: pointer;

      img {
        width: 100%;
        height: 56px;
        object-fit: cover;
        border-radius: 6px;
      }

      &[aria-current='true'] {
        border-color: #4f86f0;
        color: #fff;
      }

      &:focus-visible {
        outline: 2px solid #8fb4ff;
        outline-offset: 2px;
      }
    }

    @media (max-width: 720px) {
      .viewer__stage {
        padding: 8px;
        flex-direction: column;
      }

      .viewer__nav {
        display: none;
      }
    }
  `,
})
export class DocumentViewerDialog {
  readonly data = inject<DocumentViewerData>(DIALOG_DATA);
  readonly ref = inject(DialogRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');

  readonly zooms = ZOOMS;
  readonly documents = signal<ViewerDocument[]>(this.data.documents);
  readonly index = signal(
    Math.min(Math.max(this.data.index, 0), Math.max(this.data.documents.length - 1, 0)),
  );
  readonly zoomStep = signal(0);
  readonly rotation = signal(0);
  readonly compare = signal(false);
  readonly failed = signal(false);
  readonly reloading = signal(false);
  readonly panning = signal(false);
  /** Taille réelle de l'image affichée, connue une fois chargée. */
  readonly natural = signal<{ w: number; h: number } | null>(null);
  /** Place disponible dans la zone de l'image. */
  readonly area = signal<{ w: number; h: number }>({ w: 0, h: 0 });

  readonly current = computed(() => this.documents()[this.index()]!);
  readonly selfie = computed(() => this.documents().find((d) => d.kind === 'SELFIE') ?? null);
  readonly canCompare = computed(() => !!this.selfie() && this.current().kind !== 'SELFIE');
  readonly zoomLabel = computed(() => `${Math.round(ZOOMS[this.zoomStep()]! * 100)} %`);

  /** Dimensions de l'image et de son cadre (le cadre suit la rotation, pour que le défilement reste juste). */
  readonly size = computed(() => {
    const n = this.natural();
    const a = this.area();
    if (!n || a.w <= 0 || a.h <= 0) return null;
    const quarter = (this.rotation() / 90) % 2 === 1;
    const [w, h] = quarter ? [n.h, n.w] : [n.w, n.h];
    const scale = Math.min(a.w / w, a.h / h, MAX_FIT) * ZOOMS[this.zoomStep()]!;
    return { imgW: n.w * scale, imgH: n.h * scale, boxW: w * scale, boxH: h * scale };
  });

  private panStart: { x: number; y: number; left: number; top: number } | null = null;

  constructor() {
    afterNextRender(() => {
      const el = this.stage().nativeElement;
      const measure = () =>
        this.area.set({ w: el.clientWidth - 2 * PAD, h: el.clientHeight - 2 * PAD });
      measure();
      if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        this.destroyRef.onDestroy(() => observer.disconnect());
      }
    });
  }

  go(i: number): void {
    if (i < 0 || i >= this.documents().length || i === this.index()) return;
    this.index.set(i);
    this.natural.set(null);
    this.zoomStep.set(0);
    this.rotation.set(0);
    this.failed.set(false);
  }

  zoomIn(): void {
    this.setZoom(this.zoomStep() + 1);
  }

  zoomOut(): void {
    this.setZoom(this.zoomStep() - 1);
  }

  fit(): void {
    this.setZoom(0);
  }

  rotate(): void {
    this.rotation.set((this.rotation() + 90) % 360);
  }

  onLoad(event: Event): void {
    const img = event.target as HTMLImageElement;
    this.natural.set({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
  }

  async reload(): Promise<void> {
    if (!this.data.reload) return;
    const kind = this.current().kind;
    this.reloading.set(true);
    try {
      const docs = await this.data.reload();
      if (docs.length) {
        this.documents.set(docs);
        this.index.set(
          Math.max(
            0,
            docs.findIndex((d) => d.kind === kind),
          ),
        );
        this.natural.set(null);
        this.failed.set(false);
      }
    } catch {
      // Le message reste affiché : l'administrateur peut réessayer ou fermer.
    } finally {
      this.reloading.set(false);
    }
  }

  startPan(event: PointerEvent): void {
    if (this.zoomStep() === 0 || event.button !== 0) return;
    const el = this.stage().nativeElement;
    this.panStart = { x: event.clientX, y: event.clientY, left: el.scrollLeft, top: el.scrollTop };
    this.panning.set(true);
    el.setPointerCapture?.(event.pointerId);
  }

  pan(event: PointerEvent): void {
    const start = this.panStart;
    if (!start) return;
    const el = this.stage().nativeElement;
    el.scrollLeft = start.left - (event.clientX - start.x);
    el.scrollTop = start.top - (event.clientY - start.y);
  }

  endPan(): void {
    this.panStart = null;
    this.panning.set(false);
  }

  onKey(event: KeyboardEvent): void {
    if ((event.target as HTMLElement | null)?.closest?.('input, select, textarea')) return;
    switch (event.key) {
      case 'ArrowLeft':
        this.go(this.index() - 1);
        break;
      case 'ArrowRight':
        this.go(this.index() + 1);
        break;
      case '+':
      case '=':
        this.zoomIn();
        break;
      case '-':
        this.zoomOut();
        break;
      case '0':
        this.fit();
        break;
      case 'r':
      case 'R':
        this.rotate();
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  /** Change le zoom en gardant le centre de l'image au centre de la zone. */
  private setZoom(step: number): void {
    const next = Math.min(Math.max(step, 0), ZOOMS.length - 1);
    if (next === this.zoomStep()) return;
    const el = this.stage().nativeElement;
    const cx = el.scrollWidth > 0 ? (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth : 0.5;
    const cy = el.scrollHeight > 0 ? (el.scrollTop + el.clientHeight / 2) / el.scrollHeight : 0.5;
    this.zoomStep.set(next);
    afterNextRender(
      () => {
        el.scrollLeft = cx * el.scrollWidth - el.clientWidth / 2;
        el.scrollTop = cy * el.scrollHeight - el.clientHeight / 2;
      },
      { injector: this.injector },
    );
  }
}

/** Ouvre la visionneuse en grand (presque tout l'écran). */
export function openDocumentViewer(dialog: Dialog, data: DocumentViewerData): void {
  dialog.open<void, DocumentViewerData>(DocumentViewerDialog, {
    data,
    panelClass: ['kp-dialog-panel', 'kp-dialog-panel--viewer'],
    ariaLabelledBy: 'viewer-title',
    autoFocus: 'dialog',
  });
}
