import { Dialog } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import type { DashboardDto, NfcTransactionDto, PermissionKey } from '../../domain';
import { AuthStore } from '../../core/auth/auth.store';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import { makeMe, makeSignups } from '../../testing/fixtures';
import { CreateAccountDialog } from '../accounts/create-account.dialog';
import { RegisterChipDialog } from '../nfc/register-chip.dialog';
import { DashboardPage } from './dashboard.page';

const HOUR = 3_600_000;

function payment(over: Partial<NfcTransactionDto> = {}): NfcTransactionDto {
  return {
    id: 't1',
    createdAt: new Date(Date.now() - 10 * 60_000).toISOString(),
    chip: { id: 'c1', uid: '04A1B2C3', label: null },
    account: { id: 'a1', displayName: 'Grâce Mbuyi' },
    merchant: { id: 'm1', displayName: 'Boutique Lisanga' },
    amount: '25000',
    currency: 'CDF',
    fee: '0',
    feePayer: 'MERCHANT',
    status: 'SUCCEEDED',
    failureReason: null,
    ...over,
  };
}

function dashboard(over: Partial<DashboardDto> = {}): DashboardDto {
  const now = Date.now();
  return {
    generatedAt: new Date(now).toISOString(),
    accounts: {
      clients: { total: 1248, newThisWeek: 36 },
      agents: { total: 40, active: 30 },
      merchants: { total: 87, activating: 5 },
      clientsByStatus: { verified: 912, pending: 17, none: 301, blocked: 18 },
      // Aujourd'hui (index 29) : 3 clients et 1 agent ; 9 jours plus tôt : 2 marchands
      signups: makeSignups({ 29: { clients: 3, agents: 1 }, 20: { merchants: 2 } }),
    },
    kyc: {
      pending: 17,
      late: 3,
      infoRequested: 2,
      approvedThisWeek: 11,
      oldest: [
        {
          id: 'k1',
          profile: 'CLIENT',
          requestLabel: 'niveau 1 demandé',
          submittedAt: new Date(now - 72 * HOUR).toISOString(),
          account: { id: 'a1', displayName: 'Grâce Mbuyi', type: 'CLIENT', phone: '+243812345678' },
        },
        {
          id: 'k2',
          profile: 'AGENT',
          requestLabel: 'niveau agent',
          submittedAt: new Date(now - 20 * HOUR).toISOString(),
          account: {
            id: 'a2',
            displayName: 'Patrick Ilunga',
            type: 'AGENT',
            phone: '+243851122334',
          },
        },
      ],
    },
    nfc: {
      activeChips: 64,
      newChipsThisWeek: 4,
      payments: {
        count: 30,
        previousCount: 24,
        volumes: [
          { currency: 'CDF', total: '1250000' },
          { currency: 'USD', total: '310.5' },
        ],
      },
      recentPayments: [
        payment(),
        payment({
          id: 't2',
          account: { id: 'a3', displayName: 'Jonathan Kasongo' },
          merchant: null,
          amount: '9',
          currency: 'USD',
          status: 'FAILED',
          failureReason: 'Solde insuffisant',
        }),
      ],
    },
    recentActivity: [
      {
        id: 'l1',
        createdAt: new Date(now - 5 * 60_000).toISOString(),
        adminName: 'M. Lukusa',
        adminPhotoUrl: null,
        adminId: 'ad1',
        type: 'KYC',
        action: 'KYC_APPROVED',
        actionLabel: 'Dossier validé',
        targetType: 'KYC_SUBMISSION',
        targetId: 'k0',
        targetLabel: 'Jonathan Kasongo',
        detail: null,
        ip: '41.243.12.xxx',
      },
    ],
    ...over,
  };
}

const VIEW: PermissionKey[] = [
  'DASHBOARD:VIEW',
  'ACCOUNTS:VIEW',
  'KYC:VIEW',
  'NFC:VIEW',
  'AUDIT:VIEW',
];
const ALL: PermissionKey[] = [...VIEW, 'ACCOUNTS:EDIT', 'NFC:EDIT', 'CURRENCIES:VIEW'];

async function setup(permissions: PermissionKey[] = ALL) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  TestBed.inject(AuthStore).setMe(makeMe({ firstName: 'Chadrack' }, permissions));
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(DashboardPage);
  const http = TestBed.inject(HttpTestingController);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  await fixture.whenStable();
  const respond = async (body: DashboardDto) => {
    http.expectOne('/api/admin/dashboard').flush(body);
    await settle();
  };
  /** Texte visible de chaque élément ; ses blocs (libellé, valeur…) séparés par une espace. */
  const text = (selector: string) =>
    [...el.querySelectorAll(selector)].map((n) =>
      [...n.childNodes]
        .filter((c) => c.nodeType === Node.ELEMENT_NODE || c.nodeType === Node.TEXT_NODE)
        .map((c) => c.textContent ?? '')
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim(),
    );
  const hrefs = (selector: string) =>
    [...el.querySelectorAll(selector)].map((a) => a.getAttribute('href'));
  return { fixture, http, el, settle, respond, text, hrefs, navigate };
}

describe('DashboardPage', () => {
  it('en-tête : salutation, date et heure de Kinshasa, cloche des dossiers KYC en retard', async () => {
    const { el, respond } = await setup();
    await respond(dashboard());
    expect(el.querySelector('.page-header__subtitle')?.textContent).toBe(
      'Bonjour Chadrack, bienvenue sur KinPay Cash Admin.',
    );
    expect(el.querySelector('.dash__when strong')?.textContent).toMatch(
      /^\p{Lu}\p{L}+ \d+ \p{L}+ 2026$/u,
    );
    expect(el.querySelector('.dash__when-text span')?.textContent).toMatch(
      /^\d\d:\d\d \(UTC\+1\)$/,
    );
    const bell = el.querySelector('.dash__bell')!;
    expect(bell.getAttribute('href')).toBe('/admin/kyc');
    expect(bell.getAttribute('aria-label')).toBe('3 dossiers KYC en retard (plus de 48 h)');
    expect(bell.querySelector('.dash__bell-count')?.textContent).toBe('3');
  });

  it('cartes vedettes : clients, validation KYC, paiements NFC, puces ; chacune mène à son écran', async () => {
    const { respond, text, hrefs } = await setup();
    await respond(dashboard());
    // Chiffre et pastille d'évolution sur la même ligne, détail dessous
    expect(text('.hero__line')).toEqual(['1 248', '17 en attente', '30 +25 %', '64 +4']);
    expect(text('.hero__foot').map((v) => v.replace(/\s/g, ' '))).toEqual([
      '+36 nouveaux sur 7 jours',
      '1 250 000 FC · 310,5 $',
      'Puces actives',
    ]);
    expect(text('.hero__tile-text')).toEqual(['En retard 3', 'À compléter 2', 'Validés 7 j 11']);
    expect(hrefs('.hero')).toEqual([
      '/admin/comptes?type=clients',
      '/admin/kyc',
      '/admin/nfc?vue=transactions',
      '/admin/nfc',
    ]);
  });

  it('paiements en baisse ou sans historique : évolution adaptée', async () => {
    const { el, respond, text } = await setup();
    const base = dashboard().nfc!;
    await respond(
      dashboard({ nfc: { ...base, payments: { count: 12, previousCount: 16, volumes: [] } } }),
    );
    expect(el.querySelector('.hero__chip.is-down')?.textContent).toBe('−25 %');
    expect(text('.hero__foot')[1]).toBe("Réussis sur 7 jours, vs 7 jours d'avant");
  });

  it('actions rapides : seulement celles que le rôle permet', async () => {
    const { respond, text, hrefs } = await setup();
    await respond(dashboard());
    expect(text('.quick__label')).toEqual([
      'Ajouter un client',
      'Créer un marchand',
      'Enregistrer une puce',
      'Gérer les puces NFC',
      'Valider les dossiers',
      'Devises et taux',
      "Journal d'audit",
    ]);
    expect(hrefs('a.quick__item')).toEqual([
      '/admin/nfc',
      '/admin/kyc',
      '/admin/parametres',
      '/admin/audit',
    ]);
  });

  it('actions rapides en lecture seule : ni création ni enregistrement', async () => {
    const { respond, text } = await setup(VIEW);
    await respond(dashboard());
    expect(text('.quick__label')).toEqual([
      'Gérer les puces NFC',
      'Valider les dossiers',
      "Journal d'audit",
    ]);
  });

  it('« Ajouter un client » ouvre la création de compte, puis la fiche du nouveau compte', async () => {
    const { el, respond, settle, navigate } = await setup();
    await respond(dashboard());
    const open = vi
      .spyOn(TestBed.inject(Dialog), 'open')
      .mockReturnValue({ closed: of('new-id') } as never);
    const success = vi.spyOn(TestBed.inject(SnackbarService), 'success');
    el.querySelector<HTMLButtonElement>('button.quick__item')!.click();
    await settle();
    expect(open).toHaveBeenCalledWith(
      CreateAccountDialog,
      expect.objectContaining({ data: { type: 'CLIENT' } }),
    );
    expect(success).toHaveBeenCalledWith('Compte créé.');
    expect(navigate).toHaveBeenCalledWith(['/admin/comptes', 'new-id']);
  });

  it('« Enregistrer une puce » : message de réussite et tableau de bord rechargé', async () => {
    const { el, respond, settle, http } = await setup();
    await respond(dashboard());
    const open = vi
      .spyOn(TestBed.inject(Dialog), 'open')
      .mockReturnValue({ closed: of('Puce enregistrée.') } as never);
    const success = vi.spyOn(TestBed.inject(SnackbarService), 'success');
    el.querySelectorAll<HTMLButtonElement>('button.quick__item')[2]!.click();
    await settle();
    expect(open).toHaveBeenCalledWith(RegisterChipDialog, expect.anything());
    expect(success).toHaveBeenCalledWith('Puce enregistrée.');
    await respond(dashboard());
    http.verify();
  });

  it('évolution des comptes : total reconstitué jour par jour, période 30 ou 7 jours', async () => {
    const { el, respond, settle } = await setup();
    await respond(dashboard());
    expect(el.querySelector('#dash-trend + .card__subtitle')?.textContent).toContain(
      '6 nouveaux comptes sur 30 jours',
    );
    // Total actuel : 1 248 + 40 + 87 = 1 375
    expect(el.querySelector('.trend__end')?.textContent?.trim().replace(/\s/g, ' ')).toBe('1 375');

    const seven = [...el.querySelectorAll<HTMLButtonElement>('.segmented__item')].find((b) =>
      b.textContent?.includes('7 jours'),
    )!;
    seven.click();
    await settle();
    expect(seven.getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector('#dash-trend + .card__subtitle')?.textContent).toContain(
      '4 nouveaux comptes sur 7 jours',
    );
    expect(el.querySelectorAll('kp-accounts-trend-chart circle')).toHaveLength(7);
  });

  it('répartition des clients : barre segmentée (parts dedans si la place suffit) et liste chiffrée', async () => {
    const { el, respond, text } = await setup();
    await respond(dashboard());
    expect(text('.split-list li')).toEqual([
      'KYC validé 912 73 %',
      'KYC en attente 17 1 %',
      'Sans KYC (niveau 0) 301 24 %',
      'Bloqués 18 1 %',
    ]);
    const parts = el.querySelectorAll<HTMLElement>('.split__part');
    expect([...parts].map((p) => p.style.flexGrow)).toEqual(['912', '17', '301', '18']);
    expect(text('.split__pct')).toEqual(['73 %', '24 %']);
    expect(el.querySelector('.split')?.getAttribute('aria-label')).toContain('KYC validé 912');
  });

  it('derniers paiements NFC : client, marchand, montant, statut ; « Voir tout »', async () => {
    const { el, respond } = await setup();
    await respond(dashboard());
    const rows = [...el.querySelectorAll<HTMLTableRowElement>('.pay tbody tr')].map((r) =>
      [...r.cells].map((c) =>
        (c.querySelector('.pay__name') ?? c).textContent?.replace(/\s+/g, ' ').trim(),
      ),
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]!.slice(0, 4)).toEqual([
      'Grâce Mbuyi',
      'Boutique Lisanga',
      '25 000 FC',
      'Réussi',
    ]);
    expect(rows[1]!.slice(1, 4)).toEqual(['—', '9 $', 'Échoué']);
    expect(rows[0]![4]).toMatch(/^\d\d:\d\d$/);
    expect(el.querySelector('#dash-payments + .dash__more')?.getAttribute('href')).toBe(
      '/admin/nfc?vue=transactions',
    );
  });

  it('résumé : une ligne par indicateur, chacune mène à son écran', async () => {
    const { respond, text, hrefs } = await setup();
    await respond(dashboard());
    expect(text('.summary__label')).toEqual([
      'Clients',
      'Agents',
      'Marchands',
      'Puces NFC actives',
      'Paiements NFC (7 j)',
      'Dossiers KYC en attente',
    ]);
    expect(text('.summary__value')).toEqual(['1 248', '40', '87', '64', '30', '17']);
    expect(text('.summary__note')).toEqual([
      '+36 sur 7 jours',
      '30 actifs',
      '5 en activation',
      '+4 sur 7 jours',
      'paiements réussis',
      '3 en retard',
    ]);
    expect(hrefs('.summary__row')).toEqual([
      '/admin/comptes?type=clients',
      '/admin/comptes?type=agents',
      '/admin/comptes?type=marchands',
      '/admin/nfc',
      '/admin/nfc?vue=transactions',
      '/admin/kyc',
    ]);
  });

  it('dossiers à traiter et dernières actions', async () => {
    const { el, respond, text } = await setup();
    await respond(dashboard());
    const items = el.querySelectorAll('.queue__item');
    expect(items).toHaveLength(2);
    expect(items[0]!.querySelector('.queue__sub')?.textContent).toMatch(
      /Client · niveau 1 demandé · \+243 81 234 5678/,
    );
    expect(items[0]!.querySelector('.queue__age.is-late')?.textContent?.trim()).toBe('il y a 3 j');
    expect(items[1]!.querySelector('.queue__age.is-late')).toBeNull();
    expect(items[1]!.querySelector('a')?.getAttribute('href')).toBe('/admin/kyc?dossier=k2');

    expect(text('.timeline__text')).toEqual(['M. Lukusa · Dossier validé']);
    expect(el.querySelector('.timeline__target')?.textContent).toBe('Jonathan Kasongo');
    expect(el.querySelector('.timeline__time')?.textContent).toMatch(/^\d\d:\d\d$/);
    expect(el.querySelector('.dash__phase2')).not.toBeNull();
  });

  it('masque les blocs que le rôle ne permet pas de voir', async () => {
    const { el, respond, text } = await setup(['DASHBOARD:VIEW', 'ACCOUNTS:VIEW']);
    await respond(dashboard({ kyc: null, nfc: null, recentActivity: null }));
    expect(el.querySelectorAll('.hero')).toHaveLength(1);
    expect(el.querySelector('.dash__bell')).toBeNull();
    expect(el.querySelector('.quick')).toBeNull();
    expect(el.querySelector('.pay')).toBeNull();
    expect(el.querySelector('.queue')).toBeNull();
    expect(el.querySelector('.timeline')).toBeNull();
    expect(el.querySelector('kp-accounts-trend-chart')).not.toBeNull();
    expect(text('.summary__label')).toEqual(['Clients', 'Agents', 'Marchands']);
  });

  it('sans aucun bloc autorisé : message, ni cartes ni actions', async () => {
    const { el, respond } = await setup(['DASHBOARD:VIEW']);
    await respond(dashboard({ accounts: null, kyc: null, nfc: null, recentActivity: null }));
    expect(el.querySelector('.dash__none')?.textContent).toContain('aucun indicateur');
    expect(el.querySelector('.dash__heroes')).toBeNull();
    expect(el.querySelector('.quick')).toBeNull();
  });

  it('listes vides : messages dédiés, cloche sans pastille', async () => {
    const { el, text, respond } = await setup();
    const base = dashboard();
    await respond(
      dashboard({
        accounts: {
          ...base.accounts!,
          clients: { total: 0, newThisWeek: 0 },
          clientsByStatus: { verified: 0, pending: 0, none: 0, blocked: 0 },
        },
        kyc: { pending: 0, late: 0, infoRequested: 0, approvedThisWeek: 0, oldest: [] },
        nfc: {
          activeChips: 0,
          newChipsThisWeek: 0,
          payments: { count: 0, previousCount: 0, volumes: [] },
          recentPayments: [],
        },
        recentActivity: [],
      }),
    );
    expect(text('.dash__done')).toEqual([
      expect.stringContaining("Aucun paiement NFC pour l'instant"),
      expect.stringContaining('la file est vide'),
    ]);
    expect(text('.dash__empty')).toEqual([
      "Aucun client pour l'instant.",
      "Aucune action pour l'instant.",
    ]);
    expect(text('.hero__foot')).toEqual([
      'Aucun nouveau sur 7 jours',
      'Aucun paiement sur 14 jours',
      'Puces actives',
    ]);
    expect(el.querySelector('.hero__chip')).toBeNull();
    expect(el.querySelector('.dash__bell')?.getAttribute('aria-label')).toBe(
      'Aucun dossier KYC en retard',
    );
    expect(el.querySelector('.dash__bell-count')).toBeNull();
  });

  it('erreur : message et « Réessayer »', async () => {
    const { el, http, settle, respond } = await setup();
    http
      .expectOne('/api/admin/dashboard')
      .flush(
        { error: { code: 'INTERNAL', message: 'Erreur du serveur.' } },
        { status: 500, statusText: 'x' },
      );
    await settle();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Erreur du serveur.');

    el.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    await respond(dashboard());
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.querySelectorAll('.hero')).toHaveLength(4);
    http.verify();
  });
});
