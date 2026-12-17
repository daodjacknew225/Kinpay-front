import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SpaceStore } from '../../core/space/space.store';
import { makeSpaceMe } from '../../testing/space-fixtures';
import { SpaceLayoutComponent } from './space-layout.component';

async function render(type: 'CLIENT' | 'AGENT') {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  TestBed.inject(SpaceStore).setMe(makeSpaceMe({ type }));
  const fixture = TestBed.createComponent(SpaceLayoutComponent);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('Gabarit des espaces : menu latéral (D44)', () => {
  it('client : menu à gauche avec Ajouter, Envoyer, mobile money, Recevoir et Mes destinataires', async () => {
    const { el } = await render('CLIENT');
    const links = [...el.querySelectorAll<HTMLAnchorElement>('a.sidebar__link')].map((a) => [
      a.textContent?.trim(),
      a.getAttribute('href'),
    ]);
    expect(links).toEqual([
      ['Accueil', '/client'],
      ['Ajouter de l’argent', '/client/ajouter'],
      ['Envoyer', '/client/envoyer'],
      ['Mobile money', '/client/mobile-money'],
      ['Crypto money', '/client/crypto'],
      ['Mes cartes', '/client/cartes'],
      ['Recevoir', '/client/recevoir'],
      ['Mes destinataires', '/client/destinataires'],
      ['Historique', '/client/historique'],
      ['Profil', '/client/profil'],
    ]);
    // Fonctionnalités prévues : grisées, non cliquables
    const soon = [...el.querySelectorAll('.sidebar__link.is-soon')];
    expect(soon.length).toBe(7);
    expect(soon[0].getAttribute('aria-disabled')).toBe('true');
    expect(soon[0].textContent).toContain('Change');
    expect(soon[0].getAttribute('title')).toBe('Changer de devise');
    expect(soon[0].textContent).toContain('Bientôt');
    expect(el.querySelector('.sidebar__tagline')?.textContent).toBe('Espace client');
    expect(el.querySelector('.sp-user__who')?.textContent).toContain('+243 81 234 5678');
    // Salutation et date dans l'en-tête, comme dans la console
    expect(el.querySelector('.sp-hello')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Bonjour Grâce, bienvenue dans votre espace client.',
    );
    expect(el.querySelector('.sp-when__text strong')?.textContent).toBeTruthy();
  });

  it('agent : seulement Accueil, Historique et Profil', async () => {
    const { el } = await render('AGENT');
    expect(el.querySelector('.sidebar__heading')).toBeNull();
    expect([...el.querySelectorAll('.sidebar__link')].map((a) => a.textContent?.trim())).toEqual([
      'Accueil',
      'Historique',
      'Profil',
    ]);
    expect(el.querySelector('.sp-hello')?.textContent).toContain('votre espace agent');
  });

  it('petit écran : le bouton « Menu » ouvre puis ferme le tiroir', async () => {
    const { fixture, el } = await render('CLIENT');
    const button = el.querySelector<HTMLButtonElement>('.sp-topbar__menu')!;
    button.click();
    await fixture.whenStable();
    expect(el.querySelector('.sp-shell')?.classList).toContain('is-menu-open');
    expect(button.getAttribute('aria-expanded')).toBe('true');
    button.click();
    await fixture.whenStable();
    expect(el.querySelector('.sp-shell')?.classList).not.toContain('is-menu-open');
  });
});
