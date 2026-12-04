import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { DocumentViewerDialog } from './document-viewer.dialog';
import type { DocumentViewerData, ViewerDocument } from './document-viewer.dialog';

const DOCS: ViewerDocument[] = [
  { kind: 'ID_FRONT', label: 'Pièce recto', url: '/api/files/kyc/r.jpg?x=1' },
  { kind: 'ID_BACK', label: 'Pièce verso', url: '/api/files/kyc/v.jpg?x=1' },
  { kind: 'SELFIE', label: 'Selfie', url: '/api/files/kyc/s.jpg?x=1' },
];

async function setup(over: Partial<DocumentViewerData> = {}) {
  const close = vi.fn();
  const data: DocumentViewerData = { owner: 'Grâce Mbuyi', documents: DOCS, index: 0, ...over };
  TestBed.configureTestingModule({
    providers: [
      { provide: DIALOG_DATA, useValue: data },
      { provide: DialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(DocumentViewerDialog);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  const byLabel = (label: string) =>
    el.querySelector<HTMLElement>(`[aria-label="${label}"]`) ??
    [...el.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent?.trim() === label);
  const click = async (label: string) => {
    const target = byLabel(label);
    if (!target) throw new Error(`« ${label} » introuvable`);
    target.click();
    await settle();
  };
  const key = async (k: string) => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    await settle();
  };
  const title = () => el.querySelector('#viewer-title')?.textContent?.trim();
  return { el, close, settle, click, key, title, byLabel };
}

describe('DocumentViewerDialog', () => {
  it('affiche le document choisi ; vignettes, flèches et clavier pour naviguer', async () => {
    const { el, click, key, title } = await setup({ index: 1 });
    expect(title()).toBe('Pièce verso');
    expect(el.querySelector('.viewer__sub')?.textContent).toContain('Grâce Mbuyi · 2 / 3');
    expect(el.querySelectorAll('.viewer__thumb')).toHaveLength(3);
    expect(el.querySelector('.viewer__thumb[aria-current="true"]')?.textContent).toContain(
      'Pièce verso',
    );

    await click('Document précédent');
    expect(title()).toBe('Pièce recto');
    await key('ArrowRight');
    await key('ArrowRight');
    expect(title()).toBe('Selfie');
    expect(el.querySelector<HTMLButtonElement>('[aria-label="Document suivant"]')!.disabled).toBe(
      true,
    );
    // Vignette
    el.querySelectorAll<HTMLButtonElement>('.viewer__thumb')[0]!.click();
    await new Promise((r) => setTimeout(r));
    expect(title()).toBe('Pièce recto');
  });

  it('zoom, image entière et rotation ; remis à zéro au changement de document', async () => {
    const { el, click, key } = await setup();
    const zoom = () => el.querySelector('.viewer__zoom')?.textContent?.trim();
    const img = () => el.querySelector<HTMLImageElement>('.viewer__canvas img')!;
    expect(zoom()).toBe('100 %');
    await click('Zoomer');
    await key('+');
    expect(zoom()).toBe('200 %');
    await key('0');
    expect(zoom()).toBe('100 %');

    await click("Pivoter d'un quart de tour");
    expect(img().style.transform).toContain('rotate(90deg)');
    await key('r');
    expect(img().style.transform).toContain('rotate(180deg)');

    await click('Zoomer');
    await click('Document suivant');
    expect(zoom()).toBe('100 %');
    expect(img().style.transform).toContain('rotate(0deg)');
  });

  it('compare une pièce avec le selfie, côte à côte', async () => {
    const { el, click, byLabel } = await setup();
    expect(el.querySelectorAll('.viewer__pane')).toHaveLength(1);
    await click('Comparer avec le selfie');
    expect(byLabel('Comparer avec le selfie')?.getAttribute('aria-pressed')).toBe('true');
    const panes = el.querySelectorAll('.viewer__pane');
    expect(panes).toHaveLength(2);
    expect(panes[1]!.querySelector('img')?.getAttribute('src')).toBe('/api/files/kyc/s.jpg?x=1');
    expect(panes[1]!.textContent).toContain('Selfie (référence)');

    // Sur le selfie lui-même, pas de comparaison
    await click('Document suivant');
    await click('Document suivant');
    expect(byLabel('Comparer avec le selfie')).toBeUndefined();
    expect(el.querySelectorAll('.viewer__pane')).toHaveLength(1);
  });

  it('lien expiré : message et « Recharger les images » avec des liens neufs', async () => {
    const fresh = DOCS.map((d) => ({ ...d, url: d.url.replace('x=1', 'x=2') }));
    const reload = vi.fn().mockResolvedValue(fresh);
    const { el, click, settle } = await setup({ index: 1, reload });
    el.querySelector('.viewer__canvas img')!.dispatchEvent(new Event('error'));
    await settle();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'le lien sécurisé a peut-être expiré',
    );

    await click('Recharger les images');
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(el.querySelector('[role="alert"]')).toBeNull();
    // Même document, nouveau lien
    expect(el.querySelector('.viewer__canvas img')?.getAttribute('src')).toBe(
      '/api/files/kyc/v.jpg?x=2',
    );
  });

  it('un seul document : ni flèches ni vignettes ; « Fermer » ferme la visionneuse', async () => {
    const { el, click, close } = await setup({ documents: [DOCS[0]!] });
    expect(el.querySelector('.viewer__nav')).toBeNull();
    expect(el.querySelector('.viewer__thumbs')).toBeNull();
    await click('Fermer la visionneuse');
    expect(close).toHaveBeenCalled();
  });
});
