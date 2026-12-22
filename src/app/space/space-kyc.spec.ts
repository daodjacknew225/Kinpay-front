import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { SpaceKycDto } from '../domain';
import { SpaceStore } from '../core/space/space.store';
import { SnackbarService } from '../shared/ui/snackbar.service';
import { makeSpaceMe } from '../testing/space-fixtures';
import { SpaceKycPage } from './space-kyc.page';

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
/** Lecture des photos (FileReader) : plus lente sur les serveurs de CI. */
const WAIT = { timeout: 5_000, interval: 20 };

const NEW: SpaceKycDto = {
  kycLevel: 0,
  levels: [1, 2],
  requiredDocuments: ['ID_FRONT', 'ID_BACK', 'SELFIE'],
  birthDateRequired: true,
  canSubmit: true,
  submission: null,
};

const SUBMISSION = {
  id: 's1',
  status: 'PENDING' as const,
  requestedLevel: 2,
  idType: 'PASSPORT' as const,
  idTypeLabel: 'Passeport',
  idNumberMasked: '•••• 4821',
  reason: null,
  reasonLabel: null,
  submittedAt: '2026-12-22T09:00:00Z',
  reviewedAt: null,
  documents: [
    { kind: 'ID_FRONT' as const, label: 'Pièce recto' },
    { kind: 'ID_BACK' as const, label: 'Pièce verso' },
    { kind: 'SELFIE' as const, label: 'Selfie' },
  ],
};

async function render(view: SpaceKycDto) {
  URL.createObjectURL ??= () => 'blob:apercu';
  URL.revokeObjectURL ??= () => undefined;
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  TestBed.inject(SpaceStore).setMe(makeSpaceMe());
  const fixture = TestBed.createComponent(SpaceKycPage);
  const http = TestBed.inject(HttpTestingController);
  await fixture.whenStable();
  http.expectOne('/api/me/kyc').flush(view);
  const settle = async () => {
    await new Promise((r) => setTimeout(r, 10));
    await fixture.whenStable();
  };
  await settle();
  const el = fixture.nativeElement as HTMLElement;
  const type = async (selector: string, value: string, event = 'input') => {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event(event));
    await settle();
  };
  const pick = async (kind: string) => {
    const input = el.querySelector<HTMLInputElement>(`#kyc-photo-${kind}`)!;
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], `${kind}.png`, {
      type: 'image/png',
    });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  const submit = async () => {
    el.querySelector<HTMLButtonElement>('[data-submit]')!.click();
    await settle();
    await settle();
  };
  return { el, http, settle, type, pick, submit };
}

describe('Vérifier mon identité (D52)', () => {
  it('premier dossier : niveau, pièce, date de naissance, trois photos, envoi', async () => {
    const { el, http, type, pick, submit } = await render(NEW);
    expect(el.querySelector('[data-new]')).not.toBeNull();
    expect(el.querySelector<HTMLInputElement>('[data-level="2"]')!.checked).toBe(true);
    expect(
      [...el.querySelectorAll('[data-photo]')].map((p) => p.getAttribute('data-photo')),
    ).toEqual(['ID_FRONT', 'ID_BACK', 'SELFIE']);

    // Rien de rempli : erreurs, pas d'envoi
    await type('#kyc-id-number', '12');
    await submit();
    http.expectNone('/api/me/kyc');
    expect(norm(el.querySelector('[role="alert"]')?.textContent)).toContain('Numéro de pièce');

    await type('#kyc-id-type', 'PASSPORT', 'change');
    await type('#kyc-id-number', 'OB 123 4821');
    await submit();
    expect(norm(el.querySelector('[role="alert"]')?.textContent)).toBe(
      'Indiquez votre date de naissance.',
    );
    await type('#kyc-birth', '1994-05-12');
    await submit();
    expect(norm(el.querySelector('[role="alert"]')?.textContent)).toBe(
      'Il manque : pièce recto, pièce verso, selfie.',
    );

    await pick('ID_FRONT');
    await pick('ID_BACK');
    await pick('SELFIE');
    await submit();
    const req = await vi.waitFor(
      () => http.expectOne((r) => r.method === 'POST' && r.url === '/api/me/kyc'),
      WAIT,
    );
    expect(req.request.body).toMatchObject({
      requestedLevel: 2,
      idType: 'PASSPORT',
      idNumber: 'OB 123 4821',
      birthDate: '1994-05-12',
    });
    expect(req.request.body.documents.map((d: { kind: string }) => d.kind)).toEqual([
      'ID_FRONT',
      'ID_BACK',
      'SELFIE',
    ]);
    expect(req.request.body.documents[0].data).toBe('iVBORw==');
    req.flush({ ...NEW, birthDateRequired: false, canSubmit: false, submission: SUBMISSION });
    await vi.waitFor(() => expect(el.querySelector('[data-pending]')).not.toBeNull(), WAIT);
    expect(el.querySelector('[data-form]')).toBeNull();
    expect(norm(el.querySelector('[data-pending]')?.textContent)).toContain('Passeport •••• 4821');
    expect(TestBed.inject(SnackbarService).current()?.text).toBe(
      'Dossier envoyé : notre équipe va l’examiner.',
    );
  });

  it('complément demandé : motif affiché, seules les photos à remplacer sont envoyées', async () => {
    const { el, http, type, pick, submit } = await render({
      ...NEW,
      kycLevel: 1,
      levels: [2],
      birthDateRequired: false,
      submission: {
        ...SUBMISSION,
        status: 'INFO_REQUESTED',
        reason: 'SELFIE_MISMATCH',
        reasonLabel: 'Selfie non conforme',
      },
    });
    expect(norm(el.querySelector('[data-info-requested]')?.textContent)).toContain(
      'Complément demandé : Selfie non conforme',
    );
    expect(el.querySelector('[data-level]')).toBeNull();
    expect(el.querySelector('#kyc-birth')).toBeNull();
    expect(el.querySelector<HTMLSelectElement>('#kyc-id-type')!.value).toBe('PASSPORT');
    await type('#kyc-id-number', 'OB1234821');
    await pick('SELFIE');
    await submit();
    const req = await vi.waitFor(
      () => http.expectOne((r) => r.method === 'POST' && r.url === '/api/me/kyc'),
      WAIT,
    );
    expect(req.request.body).toMatchObject({ requestedLevel: 2, idType: 'PASSPORT' });
    expect(req.request.body).not.toHaveProperty('birthDate');
    expect(req.request.body.documents.map((d: { kind: string }) => d.kind)).toEqual(['SELFIE']);
    req.flush({ ...NEW, kycLevel: 1, levels: [2], canSubmit: false, submission: SUBMISSION });
  });

  it('dossier refusé : nouveau dépôt possible ; niveau 2 : identité vérifiée, sans formulaire', async () => {
    const refused = await render({
      ...NEW,
      submission: {
        ...SUBMISSION,
        status: 'REJECTED',
        reason: 'EXPIRED_ID',
        reasonLabel: 'Pièce expirée',
      },
    });
    expect(norm(refused.el.querySelector('[data-rejected]')?.textContent)).toContain(
      'Dossier refusé : Pièce expirée',
    );
    expect(refused.el.querySelector('[data-form]')).not.toBeNull();
    TestBed.resetTestingModule();

    const verified = await render({
      ...NEW,
      kycLevel: 2,
      levels: [],
      birthDateRequired: false,
      canSubmit: false,
      submission: { ...SUBMISSION, status: 'APPROVED' },
    });
    expect(norm(verified.el.querySelector('[data-verified]')?.textContent)).toContain(
      'Identité vérifiée au niveau 2',
    );
    expect(verified.el.querySelector('[data-form]')).toBeNull();
  });
});
