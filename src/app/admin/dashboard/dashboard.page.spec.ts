import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { DashboardDto, PermissionKey } from '../../domain';
import { AuthStore } from '../../core/auth/auth.store';
import { makeMe, makeSignups } from '../../testing/fixtures';
import { DashboardPage } from './dashboard.page';

const HOUR = 3_600_000;

function dashboard(over: Partial<DashboardDto> = {}): DashboardDto {
  const now = Date.now();
  return {
    generatedAt: new Date(now).toISOString(),
    accounts: {
      clients: { total: 1248, newThisWeek: 36 },
      agents: { total: 40, active: 30 },
      merchants: { total: 87, activating: 5 },
      clientsByStatus: { verified: 912, pending: 17, none: 301, blocked: 18 },
      signups: makeSignups({ 29: { clients: 3, agents: 1 }, 20: { merchants: 2 } }),
    },
    kyc: {
      pending: 17,
      late: 3,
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
  return { fixture, http, el, settle, respond, text, navigate };
}

describe('DashboardPage', () => {
  it('chiffres clés : icône, valeur, évolution, retards ; chaque carte mène à son écran', async () => {
    const { el, respond, text } = await setup();
    await respond(dashboard());

    expect(el.querySelector('.page-header__subtitle')?.textContent).toMatch(
      /^Bonjour Chadrack · .+ · mis à jour à \d\d:\d\d$/,
    );
    expect(text('.stat')).toEqual([
      'Clients 1 248 +36 sur 7 jours',
      'Agents 40 30 actifs',
      "Marchands 87 5 en cours d'activation",
      'Dossiers KYC en attente 17 3 en retard (plus de 48 h)',
    ]);
    expect([...el.querySelectorAll('.stat')].map((a) => a.getAttribute('href'))).toEqual([
      '/admin/comptes?type=clients',
      '/admin/comptes?type=agents',
      '/admin/comptes?type=marchands',
      '/admin/kyc',
    ]);
    // Jauge des agents actifs : 30 sur 40
    expect(el.querySelector<HTMLElement>('.stat__meter span')!.style.width).toBe('75%');
  });

  it('dossiers à traiter : titulaire, type, téléphone, ancienneté (rouge au-delà de 48 h), lien', async () => {
    const { el, respond } = await setup();
    await respond(dashboard());
    const items = el.querySelectorAll('.queue__item');
    expect(items).toHaveLength(2);
    expect(items[0]!.textContent).toContain('Grâce Mbuyi');
    expect(items[0]!.querySelector('.queue__sub')?.textContent).toMatch(
      /Client · niveau 1 demandé · \+243 81 234 5678/,
    );
    expect(items[0]!.querySelector('.queue__age.is-late')?.textContent?.trim()).toBe('il y a 3 j');
    expect(items[1]!.querySelector('.queue__age.is-late')).toBeNull();
    expect(items[1]!.querySelector('a')?.getAttribute('href')).toBe('/admin/kyc?dossier=k2');
  });

  it('clients par statut : barre segmentée et liste chiffrée avec les parts', async () => {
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
    expect(el.querySelector('.split')?.getAttribute('aria-label')).toContain('KYC validé 912');
  });

  it('inscriptions et dernières actions', async () => {
    const { el, respond, text } = await setup();
    await respond(dashboard());
    expect(el.querySelector('#dash-signups + .card__subtitle')?.textContent).toContain(
      '30 derniers jours · 6 nouveaux comptes',
    );
    expect(el.querySelector('kp-signups-chart')).not.toBeNull();
    expect(text('.timeline__text')).toEqual(['M. Lukusa · Dossier validé']);
    expect(el.querySelector('.timeline__target')?.textContent).toBe('Jonathan Kasongo');
    expect(el.querySelector('.timeline__time')?.textContent).toMatch(/^\d\d:\d\d$/);
    expect(el.querySelector('.dash__phase2')).not.toBeNull();
  });

  it('masque les blocs que le rôle ne permet pas de voir', async () => {
    const { el, respond } = await setup(['DASHBOARD:VIEW', 'ACCOUNTS:VIEW']);
    await respond(dashboard({ kyc: null, recentActivity: null }));
    expect(el.querySelectorAll('.stat')).toHaveLength(3);
    expect(el.querySelector('.stat--warning')).toBeNull();
    expect(el.querySelector('.queue')).toBeNull();
    expect(el.querySelector('.timeline')).toBeNull();
    expect(el.querySelector('.split-list')).not.toBeNull();
    expect(el.querySelector('kp-signups-chart')).not.toBeNull();
  });

  it('sans aucun bloc autorisé : message, ni recherche ni indicateurs', async () => {
    const { el, respond } = await setup(['DASHBOARD:VIEW']);
    await respond(dashboard({ accounts: null, kyc: null, recentActivity: null }));
    expect(el.querySelector('.dash__none')?.textContent).toContain('aucun indicateur');
    expect(el.querySelector('#dash-q')).toBeNull();
    expect(el.querySelector('.dash__stats')).toBeNull();
  });

  it('listes vides : messages dédiés', async () => {
    const { el, text, respond } = await setup();
    const base = dashboard();
    await respond(
      dashboard({
        accounts: {
          ...base.accounts!,
          clients: { total: 0, newThisWeek: 0 },
          clientsByStatus: { verified: 0, pending: 0, none: 0, blocked: 0 },
        },
        kyc: { pending: 0, late: 0, oldest: [] },
        recentActivity: [],
      }),
    );
    expect(el.querySelector('.dash__done')?.textContent).toContain('la file est vide');
    expect(text('.dash__empty')).toEqual([
      "Aucun client pour l'instant.",
      "Aucune action pour l'instant.",
    ]);
    expect(text('.stat')[0]).toBe('Clients 0 Aucun nouveau sur 7 jours');
    expect(text('.stat')[3]).toBe('Dossiers KYC en attente 0 Aucun en retard');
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
    expect(el.querySelectorAll('.stat')).toHaveLength(4);

    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Actualiser'))!.click();
    await respond(dashboard());
    http.verify();
  });
});
