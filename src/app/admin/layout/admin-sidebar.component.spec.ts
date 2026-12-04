import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ALL_PERMISSIONS, permissionKey } from '../../domain';
import { AuthStore } from '../../core/auth/auth.store';
import { makeMe } from '../../testing/fixtures';
import { AdminSidebarComponent } from './admin-sidebar.component';

async function render(me: ReturnType<typeof makeMe>) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  TestBed.inject(AuthStore).setMe(me);
  const fixture = TestBed.createComponent(AdminSidebarComponent);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const links = [...el.querySelectorAll('a')].map((a) =>
    a.textContent?.replace(/\s+/g, ' ').trim(),
  );
  return { el, links };
}

describe('AdminSidebarComponent', () => {
  it("affiche en bas le nom complet, les initiales et le rôle de l'administrateur connecté", async () => {
    const all = ALL_PERMISSIONS.map((p) => permissionKey(p.screen, p.action));
    const { el } = await render(makeMe({}, all));
    expect(el.querySelector('.sidebar__fullname')?.textContent).toBe('Chadrack KALUME');
    // Sans photo : initiales, dans un bouton qui ouvre « Ma photo » (D35)
    const avatar = el.querySelector('.sidebar__avatar-btn');
    expect(avatar?.getAttribute('aria-label')).toBe('Modifier ma photo');
    expect(avatar?.querySelector('kp-avatar')?.textContent?.trim()).toBe('CK');
    expect(el.querySelector('.sidebar__role')?.textContent).toBe('Super Admin');
    const logout = el.querySelector('button.sidebar__logout');
    expect(logout?.textContent?.trim()).toBe('Se déconnecter');
  });

  it('montre tous les écrans au Super Admin', async () => {
    const all = ALL_PERMISSIONS.map((p) => permissionKey(p.screen, p.action));
    const { links } = await render(makeMe({}, all));
    expect(links).toEqual([
      'Tableau de bord',
      'Clients, agents, marchands',
      'Validation KYC',
      'Puces NFC',
      'Devises',
      'Administrateurs',
      'Rôles et permissions',
      "Journal d'audit",
      'Support',
      'Contenu du site',
    ]);
  });

  it("masque les écrans que le rôle n'autorise pas (Support)", async () => {
    const { el, links } = await render(
      makeMe({ role: { id: 'r', name: 'Support', key: null } }, [
        'DASHBOARD:VIEW',
        'ACCOUNTS:VIEW',
        'KYC:VIEW',
        'SUPPORT:VIEW',
        'SUPPORT:EDIT',
      ]),
    );
    expect(links).toEqual([
      'Tableau de bord',
      'Clients, agents, marchands',
      'Validation KYC',
      'Support',
    ]);
    // Les groupes vides disparaissent
    const groups = [...el.querySelectorAll('.sidebar__group-label')].map((g) => g.textContent);
    expect(groups).toEqual(['Pilotage', 'Comptes', 'Autres']);
  });

  it('affiche la pastille orange du nombre de dossiers KYC en attente', async () => {
    const { el } = await render(makeMe({ counters: { kycPending: 17 } }, ['KYC:VIEW']));
    expect(el.querySelector('.sidebar__count')?.textContent).toBe('17');
  });

  it('avec une photo : la photo remplace les initiales (D35)', async () => {
    const { el } = await render(
      makeMe({ photoUrl: '/api/files/administrateurs/photos/a.jpg?x=1' }, ['DASHBOARD:VIEW']),
    );
    expect(el.querySelector('.sidebar__avatar-btn img')?.getAttribute('src')).toBe(
      '/api/files/administrateurs/photos/a.jpg?x=1',
    );
  });
});
