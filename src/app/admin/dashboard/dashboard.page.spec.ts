import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { DashboardDto, PermissionKey } from '../../domain';
import { AuthStore } from '../../core/auth/auth.store';
import { makeMe } from '../../testing/fixtures';
import { DashboardPage } from './dashboard.page';

const HOUR = 3_600_000;

function dashboard(over: Partial<DashboardDto> = {}): DashboardDto {
  const now = Date.now();
  return {
    generatedAt: new Date(now).toISOString(),
    accounts: {
      clients: { total: 1248, newThisWeek: 36 },
      agents: { total: 42, active: 38 },
      merchants: { total: 87, activating: 5 },
      clientsByStatus: { verified: 912, pending: 17, none: 301, blocked: 18 },
    },
    kyc: {
      pending: 17,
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

const ALL: PermissionKey[] = ['DASHBOARD:VIEW', 'ACCOUNTS:VIEW', 'KYC:VIEW', 'AUDIT:VIEW'];

async function setup(permissions: PermissionKey[] = ALL) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  TestBed.inject(AuthStore).setMe(makeMe({}, permissions));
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
  return { fixture, http, el, settle, respond, text, navigate };
}

describe('DashboardPage', () => {
  it('affiche les indicateurs, la file KYC, les clients par statut et les dernières actions', async () => {
    const { el, respond, text } = await setup();
    await respond(dashboard());

    const stats = text('.dash__stat');
    expect(stats[0]).toBe('Clients 1 248 +36 cette semaine');
    expect(stats[1]).toBe('Agents 42 38 actifs');
    expect(stats[2]).toBe("Marchands 87 5 en cours d'activation");
    expect(stats[3]).toBe('Dossiers KYC en attente 17 Examiner les dossiers →');
    expect(el.querySelector('.dash__stat--warning a')?.getAttribute('href')).toBe('/admin/kyc');

    // File KYC : téléphone formaté, ancienneté en rouge au-delà de 48 h, lien vers le dossier
    const rows = el.querySelectorAll('.dash__table tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toContain('Grâce Mbuyi');
    expect(rows[0]!.textContent).toContain('+243 81 234 5678');
    expect(rows[0]!.querySelector('.dash__late')?.textContent?.trim()).toBe('il y a 3 j');
    expect(rows[1]!.querySelector('.dash__late')).toBeNull();
    expect(rows[1]!.querySelector('a')?.getAttribute('href')).toBe('/admin/kyc?dossier=k2');

    // Barres proportionnelles au total des clients
    expect(text('.dash__bar-text')).toEqual([
      'KYC validé 912',
      'KYC en attente 17',
      'Sans KYC (niveau 0) 301',
      'Bloqués 18',
    ]);
    const fill = el.querySelector<HTMLElement>('.dash__bar-fill--primary')!;
    expect(parseFloat(fill.style.width)).toBeCloseTo((912 / 1248) * 100, 1);

    expect(text('.dash__action-text')).toEqual(['M. Lukusa · Dossier validé · Jonathan Kasongo']);
    expect(el.querySelector('.dash__action-time')?.textContent).toMatch(/^\d\d:\d\d$/);
    expect(el.querySelector('.dash__phase2')).not.toBeNull();
  });

  it('masque les blocs que le rôle ne permet pas de voir', async () => {
    const { el, respond } = await setup(['DASHBOARD:VIEW', 'ACCOUNTS:VIEW']);
    await respond(dashboard({ kyc: null, recentActivity: null }));
    expect(el.querySelectorAll('.dash__stat')).toHaveLength(3);
    expect(el.querySelector('.dash__stat--warning')).toBeNull();
    expect(el.querySelector('.dash__table')).toBeNull();
    expect(el.querySelector('.dash__actions')).toBeNull();
    expect(el.querySelector('.dash__bars')).not.toBeNull();
  });

  it('sans aucun bloc autorisé : message, ni recherche ni indicateurs', async () => {
    const { el, respond } = await setup(['DASHBOARD:VIEW']);
    await respond(dashboard({ accounts: null, kyc: null, recentActivity: null }));
    expect(el.querySelector('.dash__none')?.textContent).toContain('aucun indicateur');
    expect(el.querySelector('#dash-q')).toBeNull();
    expect(el.querySelector('.dash__stats')).toBeNull();
  });

  it('listes vides : messages dédiés', async () => {
    const { text, respond } = await setup();
    const base = dashboard();
    await respond(
      dashboard({
        accounts: {
          ...base.accounts!,
          clients: { total: 0, newThisWeek: 0 },
          clientsByStatus: { verified: 0, pending: 0, none: 0, blocked: 0 },
        },
        kyc: { pending: 0, oldest: [] },
        recentActivity: [],
      }),
    );
    expect(text('.dash__empty')).toEqual([
      'Aucun dossier en attente.',
      "Aucun client pour l'instant.",
      "Aucune action pour l'instant.",
    ]);
  });

  it('« Rechercher un compte » ouvre la liste des comptes filtrée', async () => {
    const { el, respond, settle, navigate } = await setup();
    await respond(dashboard());
    const input = el.querySelector<HTMLInputElement>('#dash-q')!;
    input.value = ' 0812 ';
    input.dispatchEvent(new Event('input'));
    await settle();
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    expect(navigate).toHaveBeenCalledWith(['/admin/comptes'], { queryParams: { q: '0812' } });
  });

  it('erreur : message et « Réessayer » ; « Actualiser » recharge', async () => {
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
    expect(el.querySelectorAll('.dash__stat')).toHaveLength(4);

    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Actualiser'))!.click();
    await respond(dashboard());
    http.verify();
  });
});
