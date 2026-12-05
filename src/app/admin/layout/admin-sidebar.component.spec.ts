import { Component } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ALL_PERMISSIONS, permissionKey } from '../../domain';
import type { PermissionKey } from '../../domain';
import { AuthStore } from '../../core/auth/auth.store';
import { makeMe } from '../../testing/fixtures';
import { AdminSidebarComponent } from './admin-sidebar.component';

@Component({ template: '' })
class BlankPage {}

const ALL = ALL_PERMISSIONS.map((p) => permissionKey(p.screen, p.action));

async function render(permissions: PermissionKey[], me: Parameters<typeof makeMe>[0] = {}) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: BlankPage }]),
      provideHttpClient(),
      provideHttpClientTesting(),
    ],
  });
  TestBed.inject(AuthStore).setMe(makeMe(me, permissions));
  const fixture = TestBed.createComponent(AdminSidebarComponent);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  /** Texte visible, ses blocs (libellé, mention « Bientôt »…) séparés par une espace. */
  const clean = (n: Element) =>
    [...n.childNodes]
      .filter((c) => c.nodeType === Node.ELEMENT_NODE || c.nodeType === Node.TEXT_NODE)
      .map((c) => c.textContent ?? '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  const links = () => [...el.querySelectorAll('a.sidebar__link')].map(clean);
  const entries = () => [...el.querySelectorAll('.sidebar__list > li > .sidebar__link')].map(clean);
  const active = () => [...el.querySelectorAll('.sidebar__link.is-active')].map(clean);
  const go = async (url: string) => {
    await TestBed.inject(Router).navigateByUrl(url);
    await fixture.whenStable();
  };
  return { fixture, el, links, entries, active, go };
}

describe('AdminSidebarComponent', () => {
  it('marque et nom : « KinPay Cash », « Plateforme d’Administration »', async () => {
    const { el } = await render(ALL);
    expect(el.querySelector('.sidebar__name')?.textContent).toBe('KinPay Cash');
    expect(el.querySelector('.sidebar__tagline')?.textContent).toBe("Plateforme d'Administration");
  });

  it('Super Admin : liste de la maquette, écrans de phase 2 grisés « Bientôt », Paramètres', async () => {
    const { el, entries } = await render(ALL);
    expect(entries()).toEqual([
      'Tableau de bord',
      'Comptes clients',
      'Agents',
      'Marchands',
      'Puce NFC',
      'Cartes virtuelles Bientôt',
      'Portefeuilles Crypto Bientôt',
      'Transactions Bientôt',
      'KYC / Vérification',
      'Rapports & Statistiques Bientôt',
      'Support Bientôt',
      'Contenu du site Bientôt',
      'Paramètres',
    ]);
    // Les entrées « Bientôt » ne sont ni des liens ni focalisables
    const soon = el.querySelectorAll('.sidebar__link.is-soon');
    expect(soon).toHaveLength(6);
    expect([...soon].every((s) => s.tagName === 'SPAN' && s.getAttribute('aria-disabled'))).toBe(
      true,
    );
    expect(el.querySelector('.sidebar__group-label')).toBeNull();
  });

  it('les comptes mènent chacun à leur onglet', async () => {
    const { el } = await render(ALL);
    const hrefs = [...el.querySelectorAll('a.sidebar__link')]
      .map((a) => a.getAttribute('href'))
      .slice(0, 4);
    expect(hrefs).toEqual([
      '/admin',
      '/admin/comptes?type=clients',
      '/admin/comptes?type=agents',
      '/admin/comptes?type=marchands',
    ]);
  });

  it('Paramètres se déplie : devises, administrateurs, rôles, journal', async () => {
    const { el, links, fixture } = await render(ALL);
    const toggle = el.querySelector<HTMLButtonElement>('.sidebar__toggle')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('.sidebar__sub')).toBeNull();

    toggle.click();
    await fixture.whenStable();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('.sidebar__sub')?.id).toBe(toggle.getAttribute('aria-controls'));
    expect(links().slice(-4)).toEqual([
      'Devises et taux',
      'Administrateurs',
      'Rôles et permissions',
      "Journal d'audit",
    ]);

    toggle.click();
    await fixture.whenStable();
    expect(el.querySelector('.sidebar__sub')).toBeNull();
  });

  it('surbrillance : onglet de l’écran Comptes, sous-menu ouvert sur l’un de ses écrans', async () => {
    const { el, active, go } = await render(ALL);
    await go('/admin/comptes');
    expect(active()).toEqual(['Comptes clients']);
    await go('/admin/comptes?type=agents');
    expect(active()).toEqual(['Agents']);
    await go('/admin/kyc?dossier=k1');
    expect(active()).toEqual(['KYC / Vérification']);
    expect(el.querySelector('.sidebar__link.is-active')?.getAttribute('aria-current')).toBe('page');
    await go('/admin/roles');
    expect(active()).toEqual(['Rôles et permissions']);
    expect(el.querySelector('.sidebar__toggle')?.getAttribute('aria-expanded')).toBe('true');
    await go('/admin');
    expect(active()).toEqual(['Tableau de bord']);
  });

  it("masque les écrans que le rôle n'autorise pas ; Paramètres disparaît s'il est vide", async () => {
    const { links, el } = await render(['DASHBOARD:VIEW', 'ACCOUNTS:VIEW', 'KYC:VIEW']);
    expect(links()).toEqual([
      'Tableau de bord',
      'Comptes clients',
      'Agents',
      'Marchands',
      'KYC / Vérification',
    ]);
    expect(el.querySelector('.sidebar__toggle')).toBeNull();
    // Les entrées « Bientôt » restent visibles
    expect(el.querySelectorAll('.sidebar__link.is-soon')).toHaveLength(6);
  });

  it('pastille du nombre de dossiers KYC en attente ; encart « KinPay Cash » en bas', async () => {
    const { el } = await render(['KYC:VIEW'], { counters: { kycPending: 17 } });
    expect(el.querySelector('.sidebar__count')?.textContent).toBe('17');
    expect(el.querySelector('.sidebar__promo-title')?.textContent).toBe('KinPay Cash');
    expect(el.querySelector('.sidebar__promo')?.getAttribute('aria-hidden')).toBe('true');
    // Le profil n'est plus dans le menu (en haut à droite des écrans)
    expect(el.querySelector('.sidebar__user')).toBeNull();
  });
});
