import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { SubmitKycDialog } from './submit-kyc.dialog';
import type { SubmitKycData } from './submit-kyc.dialog';

async function setup(data: SubmitKycData) {
  URL.createObjectURL ??= () => 'blob:apercu';
  URL.revokeObjectURL ??= () => undefined;
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: DIALOG_DATA, useValue: data },
      { provide: DialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(SubmitKycDialog);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const http = TestBed.inject(HttpTestingController);
  const settle = async () => {
    await new Promise((r) => setTimeout(r, 10));
    await fixture.whenStable();
  };
  const pick = async (kind: string) => {
    const input = el.querySelector<HTMLInputElement>(`#sk-${kind}`)!;
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], `${kind}.png`, {
      type: 'image/png',
    });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  const type = async (selector: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  const submit = async () => {
    el.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await settle();
    await settle();
  };
  return { el, http, close, settle, pick, type, submit };
}

/** Lecture des photos (FileReader) : plus lente sur les serveurs de CI. */
const WAIT = { timeout: 5_000, interval: 20 };

const client = { id: 'a1', displayName: 'Grâce Mbuyi', type: 'CLIENT' as const, kycLevel: 0 };

describe('SubmitKycDialog', () => {
  it('client : niveaux au-dessus du sien, trois photos exigées, envoi en base64', async () => {
    const { el, http, close, pick, type, submit } = await setup({
      account: client,
      complement: false,
    });
    expect([...el.querySelectorAll('.sk__level')].map((l) => l.textContent?.trim())).toEqual([
      'Niveau 1',
      'Niveau 2',
    ]);
    expect([...el.querySelectorAll('.sk__doc-name')].map((n) => n.textContent)).toEqual([
      'Pièce recto',
      'Pièce verso',
      'Selfie',
    ]);
    await type('#sk-idnumber', '1234 5678');
    await submit();
    http.expectNone('/api/admin/accounts/a1/kyc');
    expect(TestBed.inject(SnackbarService).current()?.text).toBe(
      'Il manque : pièce recto, pièce verso, selfie.',
    );

    await pick('ID_FRONT');
    await pick('ID_BACK');
    await pick('SELFIE');
    await submit();
    const req = await vi.waitFor(() => http.expectOne('/api/admin/accounts/a1/kyc'), WAIT);
    expect(req.request.body).toMatchObject({
      requestedLevel: 1,
      idType: 'VOTER_CARD',
      idNumber: '1234 5678',
    });
    expect(req.request.body.documents.map((d: { kind: string }) => d.kind)).toEqual([
      'ID_FRONT',
      'ID_BACK',
      'SELFIE',
    ]);
    expect(req.request.body.documents[0].data).toBe('iVBORw==');
    req.flush({});
    await vi.waitFor(
      () => expect(close).toHaveBeenCalledWith('Dossier KYC déposé : il attend une décision.'),
      WAIT,
    );
  });

  it('marchand : niveau 2 fixe et RCCM demandé ; complément : seuls les documents à remplacer', async () => {
    const merchant = await setup({
      account: { id: 'm1', displayName: 'Boutique', type: 'MERCHANT', kycLevel: 0 },
      complement: false,
    });
    expect(merchant.el.querySelector('.sk__fixed')?.textContent).toContain('Niveau 2 (marchand)');
    expect(merchant.el.textContent).toContain('RCCM');
    TestBed.resetTestingModule();

    const { http, close, pick, type, submit } = await setup({ account: client, complement: true });
    await type('#sk-idnumber', '12345678');
    await pick('SELFIE');
    await submit();
    const req = await vi.waitFor(() => http.expectOne('/api/admin/accounts/a1/kyc'), WAIT);
    expect(req.request.body.documents.map((d: { kind: string }) => d.kind)).toEqual(['SELFIE']);
    req.flush({});
    await vi.waitFor(
      () =>
        expect(close).toHaveBeenCalledWith(
          'Complément déposé : le dossier est de nouveau en attente.',
        ),
      WAIT,
    );
  });
});
