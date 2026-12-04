import { Dialog } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import type { KycQueueResponse, KycSubmissionDto, PermissionKey } from '../../domain';
import { AuthStore } from '../../core/auth/auth.store';
import { makeMe } from '../../testing/fixtures';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { KycPage } from './kyc.page';

const HOUR = 3_600_000;

function queue(): KycQueueResponse {
  return {
    items: [
      {
        id: 'k1',
        status: 'PENDING',
        profile: 'CLIENT',
        requestedLevel: 1,
        requestLabel: 'niveau 1 demandé',
        submittedAt: new Date(Date.now() - 72 * HOUR).toISOString(),
        account: { id: 'a1', displayName: 'Grâce Mbuyi', type: 'CLIENT' },
      },
      {
        id: 'k2',
        status: 'PENDING',
        profile: 'AGENT',
        requestedLevel: 2,
        requestLabel: 'niveau agent',
        submittedAt: new Date(Date.now() - 20 * HOUR).toISOString(),
        account: { id: 'a2', displayName: 'Patrick Ilunga', type: 'AGENT' },
      },
    ],
    page: 1,
    pageSize: 100,
    total: 2,
    counts: { CLIENT: 1, AGENT: 1, MERCHANT: 0 },
  };
}

function submission(over: Partial<KycSubmissionDto> = {}): KycSubmissionDto {
  return {
    ...queue().items[0]!,
    account: {
      id: 'a1',
      displayName: 'Grâce Mbuyi',
      type: 'CLIENT',
      phone: '+243812345678',
      kycLevel: 0,
      createdAt: '2026-11-25T10:00:00.000Z',
      firstName: 'Grâce',
      lastName: 'Mbuyi',
      businessName: null,
      birthDate: '1996-08-02',
      commune: 'Lingwala',
      city: 'Kinshasa',
    },
    idType: 'VOTER_CARD',
    idTypeLabel: "Carte d'électeur",
    idNumberMasked: '•••• 4821',
    checklist: { photosReadable: false, nameMatches: false, idValid: false, selfieMatches: false },
    reason: null,
    reasonLabel: null,
    reviewedAt: null,
    reviewedBy: null,
    documents: [
      { id: 'd1', kind: 'ID_FRONT', label: 'Pièce recto', url: '/api/files/kyc/r.jpg?x=1' },
      { id: 'd2', kind: 'ID_BACK', label: 'Pièce verso', url: '/api/files/kyc/v.jpg?x=1' },
      { id: 'd3', kind: 'SELFIE', label: 'Selfie', url: '/api/files/kyc/s.jpg?x=1' },
    ],
    history: [],
    ...over,
  };
}

async function setup(permissions: PermissionKey[] = ['KYC:VIEW', 'KYC:EDIT', 'KYC:APPROVE']) {
  const open = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: Dialog, useValue: { open } },
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } },
    ],
  });
  TestBed.inject(AuthStore).setMe(makeMe({}, permissions));
  vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(KycPage);
  const http = TestBed.inject(HttpTestingController);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  await fixture.whenStable();
  http.expectOne((r) => r.url === '/api/admin/kyc').flush(queue());
  await settle();
  http.expectOne('/api/admin/kyc/k1').flush(submission());
  await settle();
  const button = (label: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.trim().startsWith(label),
    );
  return { el, http, settle, button, open };
}

describe('KycPage', () => {
  it('file d’attente (ancienneté en rouge au-delà de 48 h) et premier dossier ouvert', async () => {
    const { el } = await setup();
    expect(el.querySelector('kp-page-header')?.textContent).toContain(
      '2 dossiers en attente · le plus ancien depuis 3 j',
    );
    const items = [...el.querySelectorAll('.kyc__item')];
    expect(items[0]!.textContent).toContain('Client · niveau 1 demandé');
    expect(items[0]!.querySelector('.kyc__age')?.classList).toContain('is-late');
    expect(items[1]!.querySelector('.kyc__age')?.textContent?.trim()).toBe('20 h');
    expect(items[1]!.querySelector('.kyc__age')?.classList).not.toContain('is-late');
    expect(items[0]!.classList).toContain('is-selected');

    expect(el.querySelectorAll('.kyc__doc img')).toHaveLength(3);
    expect(el.textContent).toContain('•••• 4821');
    expect(el.textContent).toContain('Lingwala, Kinshasa');
    expect(el.textContent).toContain('La notification par SMS arrivera en phase 2');
  });

  it('une vignette ouvre la visionneuse sur ce document (D37)', async () => {
    const { el, open } = await setup();
    el.querySelectorAll<HTMLButtonElement>('.kyc__doc')[2]!.click();
    expect(open).toHaveBeenCalledTimes(1);
    const config = open.mock.calls[0]![1] as {
      data: { owner: string; index: number; documents: { kind: string }[] };
    };
    expect(config.data.owner).toBe('Grâce Mbuyi');
    expect(config.data.index).toBe(2);
    expect(config.data.documents.map((d) => d.kind)).toEqual(['ID_FRONT', 'ID_BACK', 'SELFIE']);
  });

  it('valider : bouton actif seulement quand les 4 points sont cochés', async () => {
    const { el, http, settle, button } = await setup();
    const approve = button('Valider le niveau 1')!;
    expect(approve.disabled).toBe(true);
    for (const box of el.querySelectorAll<HTMLInputElement>('.kyc__check input')) box.click();
    await settle();
    expect(approve.disabled).toBe(false);
    approve.click();
    await settle();
    const req = http.expectOne('/api/admin/kyc/k1/approve');
    expect(req.request.body).toEqual({
      checklist: { photosReadable: true, nameMatches: true, idValid: true, selfieMatches: true },
    });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    // Rechargement de la file et du compteur du menu
    http.expectOne((r) => r.url === '/api/admin/kyc').flush({ ...queue(), items: [], total: 0 });
    await settle();
    http.expectOne('/api/admin/me').flush(makeMe({}, ['KYC:VIEW']));
    expect(TestBed.inject(SnackbarService).current()?.text).toBe('Grâce Mbuyi : niveau 1 validé.');
  });

  it('refuser ou demander un complément exige un motif', async () => {
    const { el, http, settle, button } = await setup();
    button('Refuser')!.click();
    await settle();
    http.expectNone('/api/admin/kyc/k1/reject');
    expect(TestBed.inject(SnackbarService).current()?.text).toBe('Choisissez un motif.');

    const select = el.querySelector<HTMLSelectElement>('#kyc-reason')!;
    select.value = 'SELFIE_MISMATCH';
    select.dispatchEvent(new Event('change'));
    await settle();
    button('Demander un complément')!.click();
    await settle();
    const req = http.expectOne('/api/admin/kyc/k1/request-info');
    expect(req.request.body.reason).toBe('SELFIE_MISMATCH');
  });

  it('sans « valider » : ni Valider ni Refuser', async () => {
    const { button } = await setup(['KYC:VIEW', 'KYC:EDIT']);
    expect(button('Valider le niveau')).toBeUndefined();
    expect(button('Refuser')).toBeUndefined();
    expect(button('Demander un complément')).toBeTruthy();
  });
});
