import { Dialog } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import type { Type } from '@angular/core';
import { of } from 'rxjs';
import { ERROR_MESSAGES } from '../../domain';
import type { SavedRecipientDto, TransferPreviewDto } from '../../domain';
import { SpaceStore } from '../../core/space/space.store';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { makeSpaceMe, makeSpaceTx, makeSpaceWallets } from '../../testing/space-fixtures';
import { counterpartLabel, signedNet, spaceNote, spaceTitle } from '../space-display';
import { SpaceRecipientsPage } from './space-recipients.page';
import { SpaceReceivePage, qrPath, sendLink } from './space-receive.page';
import { SpaceSendPage } from './space-send.page';

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

function recipient(over: Partial<SavedRecipientDto> = {}): SavedRecipientDto {
  return {
    id: 'r1',
    name: 'Jonas Kabila',
    phone: '+243899000111',
    nickname: 'Mon frère',
    lastUsedAt: null,
    createdAt: '2026-12-07T08:00:00.000Z',
    ...over,
  };
}

const PREVIEW: TransferPreviewDto = {
  recipient: { name: 'Jonas Kabila', phone: '+243899000111' },
  currency: 'CDF',
  amount: '10000',
  fee: '100',
  total: '10100',
  saved: false,
};

async function setup<T>(component: Type<T>, query: Record<string, string> = {}) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap(query) }, queryParams: of(query) },
      },
    ],
  });
  TestBed.inject(SpaceStore).setMe(makeSpaceMe());
  const fixture = TestBed.createComponent(component);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const http = TestBed.inject(HttpTestingController);
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  const type = (selector: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  const submit = async () => {
    el.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await settle();
  };
  return { fixture, el, http, settle, type, submit };
}

describe('Envoyer de l’argent (D44)', () => {
  async function ready(query: Record<string, string> = {}) {
    const s = await setup(SpaceSendPage, query);
    s.http.expectOne('/api/me/wallets').flush(makeSpaceWallets());
    s.http.expectOne('/api/me/recipients').flush([recipient()]);
    await s.settle();
    return s;
  }

  it('saisie → vérification (frais, total) → code PIN → reçu', async () => {
    const { el, http, type, submit, settle } = await ready();
    expect(norm(el.textContent)).toContain('Solde disponible : 19 800 FC');
    type('#to-phone', '089 900 0111');
    type('#amount', '10 000');
    type('#note', 'Loyer');
    await submit();
    const p = http.expectOne('/api/me/transfers/preview');
    expect(p.request.body).toEqual({ phone: '+243899000111', currency: 'CDF', amount: '10000' });
    p.flush(PREVIEW);
    await settle();

    const text = norm(el.textContent);
    expect(text).toContain('Vérifiez avant d’envoyer');
    expect(text).toContain('Jonas Kabila');
    expect(norm(el.querySelector('.ss__total dd')?.textContent)).toBe('10 100 FC');
    expect(text).toContain('Ajouter Jonas Kabila à mes destinataires');

    // Code PIN incomplet : refusé avant l'envoi
    await submit();
    http.expectNone('/api/me/transfers');
    expect(norm(el.textContent)).toContain('Saisissez votre code PIN à 6 chiffres.');

    el.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
    type('#pin', '481516');
    await submit();
    const req = http.expectOne('/api/me/transfers');
    expect(req.request.body).toMatchObject({
      phone: '+243899000111',
      currency: 'CDF',
      amount: '10000',
      pin: '481516',
      note: 'Loyer',
      saveRecipient: true,
    });
    expect(req.request.body.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    req.flush({
      ...makeSpaceTx({
        type: 'TRANSFER',
        amount: '10000',
        fee: '100',
        net: '10100',
        direction: 'DEBIT',
        channel: null,
        counterpart: 'Jonas Kabila',
      }),
      balanceAfter: '9700',
    });
    await settle();
    const done = norm(el.textContent);
    expect(done).toContain('Envoi effectué');
    expect(done).toContain('à Jonas Kabila');
    expect(done).toContain('Solde restant9 700 FC');
  });

  it('code PIN incorrect : message sous le champ, on reste sur la vérification', async () => {
    const { el, http, type, submit, settle } = await ready({ to: '+243899000111' });
    expect(el.querySelector<HTMLInputElement>('#to-phone')!.value).toBe('+243 89 900 0111');
    // Le destinataire du carnet est reconnu
    expect(el.querySelector('.chip.is-selected')?.textContent?.trim()).toBe('Mon frère');
    type('#amount', '500');
    await submit();
    http.expectOne('/api/me/transfers/preview').flush({ ...PREVIEW, amount: '500', saved: true });
    await settle();
    expect(el.textContent).not.toContain('à mes destinataires');

    type('#pin', '000000');
    await submit();
    http
      .expectOne('/api/me/transfers')
      .flush(
        { error: { code: 'TRANSFER_PIN_INVALID', message: ERROR_MESSAGES.TRANSFER_PIN_INVALID } },
        { status: 400, statusText: 'Bad Request' },
      );
    await settle();
    expect(el.querySelector('.field__error')?.textContent).toContain('Code PIN incorrect');
    expect(el.querySelector<HTMLInputElement>('#pin')!.value).toBe('');
    expect(norm(el.textContent)).toContain('Vérifiez avant d’envoyer');
  });

  it('destinataire inconnu : message de l’API en snackbar', async () => {
    const { http, type, submit } = await ready();
    type('#to-phone', '0812345670');
    type('#amount', '100');
    await submit();
    http.expectOne('/api/me/transfers/preview').flush(
      {
        error: {
          code: 'TRANSFER_RECIPIENT_NOT_FOUND',
          message: ERROR_MESSAGES.TRANSFER_RECIPIENT_NOT_FOUND,
        },
      },
      { status: 404, statusText: 'Not Found' },
    );
    await new Promise((r) => setTimeout(r));
    expect(TestBed.inject(SnackbarService).current()).toMatchObject({
      kind: 'error',
      text: ERROR_MESSAGES.TRANSFER_RECIPIENT_NOT_FOUND,
    });
  });

  it('montant : trop de décimales refusé avant l’envoi', async () => {
    const { el, http, type, submit } = await ready();
    type('#to-phone', '0899000111');
    type('#amount', '10,555');
    await submit();
    http.expectNone('/api/me/transfers/preview');
    expect(el.textContent).toContain('2 décimales au plus pour cette devise.');
  });
});

describe('Recevoir de l’argent (D44)', () => {
  it('QR code du lien d’envoi et numéro du client', async () => {
    const { el } = await setup(SpaceReceivePage);
    expect(norm(el.textContent)).toContain('+243 81 234 5678');
    const path = el.querySelector('.sr__qr svg path')?.getAttribute('d') ?? '';
    expect(path.length).toBeGreaterThan(100);
    expect(sendLink('https://app.kinpay.cd', '+243812345678')).toBe(
      'https://app.kinpay.cd/client/envoyer?to=%2B243812345678',
    );
    // QR code version 3 ou plus pour ce lien : 29 modules + 2 × 4 de marge
    expect(qrPath(sendLink('https://app.kinpay.cd', '+243812345678')).size).toBeGreaterThanOrEqual(
      37,
    );
  });

  it('« Copier mon numéro » met le numéro dans le presse-papiers', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { el, settle } = await setup(SpaceReceivePage);
    [...el.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.includes('Copier'))!
      .click();
    await settle();
    expect(writeText).toHaveBeenCalledWith('+243 81 234 5678');
    expect(TestBed.inject(SnackbarService).current()?.text).toBe('Numéro copié.');
  });
});

describe('Mes destinataires (D44)', () => {
  it('liste, ajout par numéro, retrait après confirmation', async () => {
    const { el, http, type, submit, settle } = await setup(SpaceRecipientsPage);
    http.expectOne('/api/me/recipients').flush([recipient()]);
    await settle();
    expect(norm(el.textContent)).toContain('Mon frère');
    expect(norm(el.textContent)).toContain('Jonas Kabila · +243 89 900 0111');

    type('#r-phone', '0812000002');
    type('#r-nick', 'Maman');
    await submit();
    const add = http.expectOne((r) => r.method === 'POST' && r.url === '/api/me/recipients');
    expect(add.request.body).toEqual({ phone: '+243812000002', nickname: 'Maman' });
    add.flush(recipient({ id: 'r2', name: 'Marie Ilunga', nickname: 'Maman' }));
    await settle();
    http
      .expectOne((r) => r.method === 'GET')
      .flush([recipient(), recipient({ id: 'r2', name: 'Marie Ilunga', nickname: 'Maman' })]);
    await settle();
    expect(TestBed.inject(SnackbarService).current()?.text).toContain('Marie Ilunga est ajouté');

    // Retrait : confirmation, puis appel
    const open = vi
      .spyOn(TestBed.inject(Dialog), 'open')
      .mockReturnValue({ closed: of(true) } as never);
    el.querySelector<HTMLButtonElement>(
      '[aria-label="Retirer Jonas Kabila de mes destinataires"]',
    )!.click();
    await settle();
    expect(open).toHaveBeenCalled();
    http.expectOne((r) => r.method === 'DELETE' && r.url === '/api/me/recipients/r1').flush(null);
    await settle();
    http.expectOne((r) => r.method === 'GET').flush([]);
    await settle();
    expect(el.textContent).toContain('Aucun destinataire enregistré');
  });
});

describe('Libellés d’un envoi (D44)', () => {
  it('l’expéditeur voit « Envoi à … », le destinataire « Argent reçu de … »', () => {
    const sent = makeSpaceTx({
      type: 'TRANSFER',
      direction: 'DEBIT',
      channel: null,
      net: '10100',
      counterpart: 'Jonas Kabila',
    });
    expect(spaceTitle(sent, 'CLIENT')).toBe('Envoi');
    expect(spaceNote(sent, 'CLIENT')).toBe('À Jonas Kabila');
    expect(counterpartLabel(sent, 'CLIENT')).toBe('Destinataire');
    expect(norm(signedNet(sent))).toBe('− 10 100 FC');

    const received = { ...sent, direction: 'CREDIT' as const, counterpart: 'Grâce Mbuyi' };
    expect(spaceTitle(received, 'CLIENT')).toBe('Argent reçu');
    expect(spaceNote(received, 'CLIENT')).toBe('De Grâce Mbuyi');
    expect(counterpartLabel(received, 'CLIENT')).toBe('Expéditeur');
  });
});
