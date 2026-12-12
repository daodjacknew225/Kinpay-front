import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { SpaceStore } from '../../core/space/space.store';
import { makeSpaceMe } from '../../testing/space-fixtures';
import { SpaceMoneyHubPage } from './space-money-hub.page';

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

async function render(hub: 'MOBILE_MONEY' | 'CRYPTO') {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: { data: { hub } } } },
    ],
  });
  TestBed.inject(SpaceStore).setMe(makeSpaceMe());
  const fixture = TestBed.createComponent(SpaceMoneyHubPage);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('Rubriques Mobile money et Crypto money', () => {
  it('Mobile money : ajouter ou envoyer de l’argent', async () => {
    const el = await render('MOBILE_MONEY');
    expect(el.querySelector('h1')?.textContent).toBe('Mobile money');
    const links = [...el.querySelectorAll<HTMLAnchorElement>('a.hub__option')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/client/mobile-money/ajouter',
      '/client/mobile-money/envoyer',
    ]);
    expect(norm(links[0]!.textContent)).toContain('Ajouter de l’argent');
    expect(norm(links[1]!.textContent)).toContain('Envoyer de l’argent');
    expect(el.querySelector('.is-soon')).toBeNull();
  });

  it('Crypto money : ajouter de l’argent, envoi vers une adresse externe bientôt', async () => {
    const el = await render('CRYPTO');
    expect(el.querySelector('h1')?.textContent).toBe('Crypto money');
    const links = [...el.querySelectorAll<HTMLAnchorElement>('a.hub__option')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/client/crypto/ajouter']);
    const soon = el.querySelector('.is-soon')!;
    expect(soon.getAttribute('aria-disabled')).toBe('true');
    expect(norm(soon.textContent)).toContain('Envoyer de l’argent');
    expect(norm(soon.textContent)).toContain('Bientôt');
  });
});
