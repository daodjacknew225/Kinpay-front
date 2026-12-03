import { Dialog } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import type { NfcChipDto, NfcChipListResponse, PermissionKey } from '../../domain';
import { AuthStore } from '../../core/auth/auth.store';
import { makeMe } from '../../testing/fixtures';
import { NfcPage } from './nfc.page';

export function chip(over: Partial<NfcChipDto> = {}): NfcChipDto {
  return {
    id: 'c1',
    uid: '04A23B1C5D6E80',
    label: 'Carte',
    status: 'ACTIVE',
    statusReason: null,
    statusChangedAt: null,
    createdAt: '2026-12-03T10:00:00.000Z',
    createdBy: 'D. Kalala',
    account: { id: 'a1', displayName: 'Doe John', phone: '+243908080848', status: 'ACTIVE' },
    replacedBy: null,
    ...over,
  };
}

function list(items: NfcChipDto[]): NfcChipListResponse {
  return {
    items,
    page: 1,
    pageSize: 20,
    total: items.length,
    counts: { ACTIVE: 1, SUSPENDED: 0, BLOCKED: 1, DEACTIVATED: 0 },
  };
}

async function setup(
  permissions: PermissionKey[] = ['NFC:VIEW', 'NFC:EDIT', 'ACCOUNTS:VIEW'],
  vue?: string,
) {
  const open = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap(vue ? { vue } : {}) } },
      },
      { provide: Dialog, useValue: { open } },
    ],
  });
  TestBed.inject(AuthStore).setMe(makeMe({}, permissions));
  vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(NfcPage);
  const http = TestBed.inject(HttpTestingController);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  await fixture.whenStable();
  return { http, el, settle, open };
}

describe('NfcPage', () => {
  it('liste les puces : identifiant formaté, client, statut et motif, lignes cliquables', async () => {
    const { http, el, settle } = await setup();
    http
      .expectOne((r) => r.url === '/api/admin/nfc/chips')
      .flush(
        list([
          chip(),
          chip({
            id: 'c2',
            uid: 'A1B2C3D4',
            label: null,
            status: 'BLOCKED',
            statusReason: 'Perte déclarée',
          }),
        ]),
      );
    await settle();
    const rows = [...el.querySelectorAll('tbody tr')];
    expect(rows[0]!.querySelector('.nfc__uid')?.textContent).toBe('04:A2:3B:1C:5D:6E:80');
    expect(rows[0]!.textContent).toContain('Doe John');
    expect(rows[0]!.textContent).toContain('+243 90 808 0848');
    expect(rows[1]!.textContent).toContain('Sans libellé');
    expect(rows[1]!.textContent).toContain('Bloquée');
    expect(rows[1]!.textContent).toContain('Perte déclarée');
    expect(rows[0]!.classList).toContain('row--link');
    expect(el.querySelector('.tabs__count')?.textContent).toBe('2');
    expect(el.textContent).toContain('+ Enregistrer une puce');
  });

  it('filtre par statut avec les pastilles', async () => {
    const { http, el, settle } = await setup();
    http.expectOne((r) => r.url === '/api/admin/nfc/chips').flush(list([chip()]));
    await settle();
    const blocked = [...el.querySelectorAll<HTMLButtonElement>('.chip')].find((b) =>
      b.textContent?.includes('Bloquée'),
    )!;
    expect(blocked.textContent).toMatch(/Bloquée\s*1/);
    blocked.click();
    await settle();
    const req = http.expectOne((r) => r.url === '/api/admin/nfc/chips');
    expect(req.request.params.get('status')).toBe('BLOCKED');
    req.flush(list([]));
  });

  it('ouvre la gestion d’une puce et recharge après une action', async () => {
    const { http, el, settle, open } = await setup();
    http.expectOne((r) => r.url === '/api/admin/nfc/chips').flush(list([chip()]));
    await settle();
    open.mockReturnValue({ closed: of('04:A2:3B:1C:5D:6E:80 : Puce bloquée.') });
    el.querySelector<HTMLButtonElement>('.row-link')!.click();
    await settle();
    expect(open.mock.calls[0]![1].data).toEqual({
      chipId: 'c1',
      canEdit: true,
      canViewAccounts: true,
    });
    http.expectOne((r) => r.url === '/api/admin/nfc/chips').flush(list([]));
  });

  it('lecture seule : ni enregistrement, « Voir » au lieu de « Gérer »', async () => {
    const { http, el, settle } = await setup(['NFC:VIEW']);
    http.expectOne((r) => r.url === '/api/admin/nfc/chips').flush(list([chip()]));
    await settle();
    expect(el.textContent).not.toContain('Enregistrer une puce');
    expect(el.querySelector('.row-link')?.textContent?.trim()).toBe('Voir');
  });

  it('transactions et frais : vides, avec l’explication de la phase 2', async () => {
    const { http, el, settle } = await setup(undefined, 'frais');
    const req = http.expectOne((r) => r.url === '/api/admin/nfc/transactions');
    expect(req.request.params.get('withFees')).toBe('true');
    req.flush({ items: [], page: 1, pageSize: 20, total: 0, feeTotals: [] });
    await settle();
    expect(el.textContent).toContain("Aucun paiement NFC pour l'instant.");
    expect(el.textContent).toContain('phase 2');
    expect(el.querySelector('.nfc__total')?.textContent).toContain("Aucun pour l'instant");
  });
});
