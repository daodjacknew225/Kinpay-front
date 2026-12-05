import { Dialog } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthStore } from '../../core/auth/auth.store';
import { makeMe } from '../../testing/fixtures';
import { PhotoDialog } from './photo.dialog';
import { ProfileMenuComponent } from './profile-menu.component';

async function render(me = makeMe({}, ['DASHBOARD:VIEW'])) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  const store = TestBed.inject(AuthStore);
  store.setMe(me);
  const fixture = TestBed.createComponent(ProfileMenuComponent);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const trigger = el.querySelector<HTMLButtonElement>('.profile')!;
  const open = async () => {
    trigger.click();
    await fixture.whenStable();
    return [...document.querySelectorAll<HTMLButtonElement>('.profile-menu__item')];
  };
  return { fixture, el, store, trigger, open };
}

describe('ProfileMenuComponent', () => {
  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((c) => c.remove()));

  it('photo (ou initiales), nom complet et rôle', async () => {
    const { trigger } = await render();
    expect(trigger.getAttribute('aria-label')).toBe('Mon compte : Chadrack KALUME');
    expect(trigger.querySelector('.profile__name')?.textContent).toBe('Chadrack KALUME');
    expect(trigger.querySelector('.profile__role')?.textContent).toBe('Super Admin');
    expect(trigger.querySelector('kp-avatar')?.textContent?.trim()).toBe('CK');
  });

  it('avec une photo : la photo remplace les initiales (D35)', async () => {
    const { trigger } = await render(
      makeMe({ photoUrl: '/api/files/administrateurs/photos/a.jpg?x=1' }, ['DASHBOARD:VIEW']),
    );
    expect(trigger.querySelector('img')?.getAttribute('src')).toBe(
      '/api/files/administrateurs/photos/a.jpg?x=1',
    );
  });

  it('menu : « Modifier ma photo » ouvre la fenêtre Ma photo, « Se déconnecter » ferme la session', async () => {
    const { trigger, open, store, fixture } = await render();
    let items = await open();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(items.map((i) => i.textContent?.trim())).toEqual([
      'Modifier ma photo',
      'Se déconnecter',
    ]);

    const dialog = vi
      .spyOn(TestBed.inject(Dialog), 'open')
      .mockReturnValue({ closed: of(undefined) } as never);
    items[0]!.click();
    await fixture.whenStable();
    expect(dialog).toHaveBeenCalledWith(
      PhotoDialog,
      expect.objectContaining({ data: expect.objectContaining({ title: 'Ma photo' }) }),
    );

    const logout = vi.spyOn(store, 'logout').mockResolvedValue();
    items = await open();
    items[1]!.click();
    expect(logout).toHaveBeenCalled();
  });

  it('sans session : rien n’est affiché', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(ProfileMenuComponent);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('.profile')).toBeNull();
  });
});
