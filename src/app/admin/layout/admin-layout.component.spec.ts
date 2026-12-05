import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthStore } from '../../core/auth/auth.store';
import { makeMe } from '../../testing/fixtures';
import { AdminLayoutComponent } from './admin-layout.component';

@Component({ template: 'page' })
class DummyPage {}

async function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'autre', component: DummyPage }]),
      provideHttpClient(),
      provideHttpClientTesting(),
    ],
  });
  TestBed.inject(AuthStore).setMe(makeMe({}, ['AUDIT:VIEW']));
  const fixture = TestBed.createComponent(AdminLayoutComponent);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const button = el.querySelector<HTMLButtonElement>('.admin-topbar__menu')!;
  const shell = el.querySelector('.admin-shell')!;
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  return { el, button, shell, settle };
}

describe('AdminLayoutComponent (menu sur petit écran)', () => {
  it('en-tête commun au-dessus du contenu, hors de la zone qui défile', async () => {
    const { el } = await setup();
    const topbar = el.querySelector('.admin-topbar')!;
    expect(topbar.querySelector('kp-admin-header')).not.toBeNull();
    expect(topbar.closest('main')).toBeNull();
    expect(el.querySelector('main#contenu router-outlet')).not.toBeNull();
  });

  it('le bouton « Menu » ouvre le tiroir et y place le focus', async () => {
    const { el, button, shell, settle } = await setup();
    expect(button.getAttribute('aria-controls')).toBe('admin-menu');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('#admin-menu')).not.toBeNull();

    button.click();
    await settle();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(shell.classList).toContain('is-menu-open');
    expect(el.querySelector('#admin-menu')!.contains(document.activeElement)).toBe(true);
  });

  it('Échap ferme le tiroir et rend le focus au bouton', async () => {
    const { button, shell, settle } = await setup();
    button.click();
    await settle();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settle();
    expect(shell.classList).not.toContain('is-menu-open');
    expect(document.activeElement).toBe(button);
  });

  it('un clic à côté ou un changement de page ferme le tiroir', async () => {
    const { el, button, shell, settle } = await setup();
    button.click();
    await settle();
    el.querySelector<HTMLElement>('.admin-backdrop')!.click();
    await settle();
    expect(shell.classList).not.toContain('is-menu-open');

    button.click();
    await settle();
    await TestBed.inject(Router).navigateByUrl('/autre');
    await settle();
    expect(shell.classList).not.toContain('is-menu-open');
  });
});
