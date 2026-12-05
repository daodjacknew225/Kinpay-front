import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { PermissionKey } from '../../domain';
import { AuthStore } from '../../core/auth/auth.store';
import { makeMe } from '../../testing/fixtures';
import { AdminHeaderComponent } from './admin-header.component';

async function render(permissions: PermissionKey[], me: Parameters<typeof makeMe>[0] = {}) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  TestBed.inject(AuthStore).setMe(makeMe(me, permissions));
  const fixture = TestBed.createComponent(AdminHeaderComponent);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('AdminHeaderComponent', () => {
  it('salutation, date et heure de Kinshasa, administrateur connecté', async () => {
    const el = await render(['DASHBOARD:VIEW']);
    expect(el.querySelector('.hdr__hello')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Bonjour Chadrack, bienvenue sur KinPay Cash Admin.',
    );
    expect(el.querySelector('.hdr__when strong')?.textContent).toMatch(
      /^\p{Lu}\p{L}+ \d+ \p{L}+ 2026$/u,
    );
    expect(el.querySelector('.hdr__when-text span')?.textContent).toMatch(/^\d\d:\d\d \(UTC\+1\)$/);
    expect(el.querySelector('kp-profile-menu .profile')).not.toBeNull();
  });

  it('sans « Validation KYC : voir » : pas de cloche', async () => {
    const el = await render(['DASHBOARD:VIEW']);
    expect(el.querySelector('.hdr__bell')).toBeNull();
  });

  it('cloche : nombre de dossiers KYC en attente, mène à l’écran KYC', async () => {
    const el = await render(['KYC:VIEW'], { counters: { kycPending: 17 } });
    const bell = el.querySelector('.hdr__bell')!;
    expect(bell.getAttribute('href')).toBe('/admin/kyc');
    expect(bell.getAttribute('aria-label')).toBe('17 dossiers KYC en attente');
    expect(bell.querySelector('.hdr__bell-count')?.textContent?.trim()).toBe('17');
  });

  it('cloche sans pastille quand aucun dossier n’attend ; « 99+ » au-delà de 99', async () => {
    let el = await render(['KYC:VIEW'], { counters: { kycPending: 0 } });
    expect(el.querySelector('.hdr__bell')?.getAttribute('aria-label')).toBe(
      'Aucun dossier KYC en attente',
    );
    expect(el.querySelector('.hdr__bell-count')).toBeNull();

    TestBed.resetTestingModule();
    el = await render(['KYC:VIEW'], { counters: { kycPending: 140 } });
    expect(el.querySelector('.hdr__bell-count')?.textContent?.trim()).toBe('99+');
  });
});
