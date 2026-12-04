import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SnackbarService } from '../../shared/ui/snackbar.service';
import type { AdminDto } from '../../domain';
import { ROLE_IDS, makeAdmin, makeRoles } from '../../testing/fixtures';
import { ManageAdminDialog } from './manage-admin.dialog';
import type { ManageAdminData } from './manage-admin.dialog';

async function setup(admin: AdminDto, overrides: Partial<ManageAdminData> = {}) {
  const roles = makeRoles();
  const data: ManageAdminData = {
    admin,
    roles,
    assignableRoles: roles,
    meId: 'moi',
    actorIsSuperAdmin: true,
    canEdit: true,
    canDelete: true,
    ...overrides,
  };
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: DIALOG_DATA, useValue: data },
      { provide: DialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(ManageAdminDialog);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const http = TestBed.inject(HttpTestingController);
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  const actionLabels = () =>
    [...el.querySelectorAll('.manage__actions button')].map((b) => b.textContent?.trim());
  const click = async (label: string) => {
    const button = [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
    if (!button) throw new Error(`Bouton « ${label} » introuvable`);
    button.click();
    await settle();
  };
  return { el, http, close, settle, actionLabels, click };
}

describe('ManageAdminDialog', () => {
  it('propose les actions selon le statut : invitation en attente', async () => {
    const { actionLabels } = await setup(makeAdmin({ status: 'INVITED', canDelete: true }));
    expect(actionLabels()).toEqual([
      "Renvoyer l'invitation",
      'Désactiver le compte',
      "Annuler l'invitation",
    ]);
  });

  it('propose les actions selon le statut : compte actif bloqué', async () => {
    const soon = new Date(Date.now() + 10 * 60_000).toISOString();
    const { el, actionLabels } = await setup(makeAdmin({ lockedUntil: soon }));
    expect(el.textContent).toMatch(/Bloqué jusqu'à/);
    expect(actionLabels()).toEqual([
      'Débloquer le compte',
      'Envoyer un lien de réinitialisation',
      'Désactiver le compte',
    ]);
  });

  it("sans « Administrateurs : supprimer », l'invitation ne peut pas être annulée", async () => {
    const { actionLabels } = await setup(makeAdmin({ status: 'INVITED', canDelete: true }), {
      canDelete: false,
    });
    expect(actionLabels()).not.toContain("Annuler l'invitation");
  });

  it('pour son propre compte : rôle verrouillé, ni désactivation ni lien de réinitialisation', async () => {
    const { el, actionLabels } = await setup(makeAdmin({ id: 'moi' }));
    expect(el.querySelector<HTMLSelectElement>('#mng-role')!.disabled).toBe(true);
    expect(el.textContent).toContain('Vous ne pouvez pas modifier votre propre rôle.');
    expect(actionLabels()).toEqual([]);
  });

  it("un Super Admin n'est modifiable que par un Super Admin", async () => {
    const { el, actionLabels } = await setup(
      makeAdmin({ role: { id: ROLE_IDS.superAdmin, name: 'Super Admin' } }),
      { actorIsSuperAdmin: false },
    );
    expect(el.textContent).toContain('Seul un Super Admin peut modifier un Super Admin.');
    expect(el.querySelector('form')).toBeNull();
    expect(actionLabels()).toEqual([]);
  });

  it("n'envoie que les champs modifiés et ferme avec un message", async () => {
    const { el, http, close, settle, click } = await setup(makeAdmin());
    const save = () =>
      [...el.querySelectorAll<HTMLButtonElement>('button')].find(
        (b) => b.textContent?.trim() === 'Enregistrer',
      )!;
    expect(save().disabled).toBe(true);

    const last = el.querySelector<HTMLInputElement>('#mng-last')!;
    last.value = 'Kabeya-Ilunga';
    last.dispatchEvent(new Event('input'));
    await settle();
    expect(save().disabled).toBe(false);

    await click('Enregistrer');
    const req = http.expectOne('/api/admin/admins/33333333-3333-4333-8333-333333333333');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ lastName: 'Kabeya-Ilunga' });
    req.flush(makeAdmin({ lastName: 'Kabeya-Ilunga' }));
    await settle();
    expect(close).toHaveBeenCalledWith(
      'Les informations de Mireille KABEYA-ILUNGA sont enregistrées.',
    );
  });

  it('demande une confirmation avant de désactiver', async () => {
    const { el, http, close, click } = await setup(makeAdmin());
    await click('Désactiver le compte');
    http.expectNone('/api/admin/admins/33333333-3333-4333-8333-333333333333');
    expect(el.querySelector('.manage__confirm')?.textContent).toContain(
      'ne pourra plus se connecter',
    );
    expect(document.activeElement?.id).toBe('manage-confirm-title');

    await click('Désactiver');
    const req = http.expectOne('/api/admin/admins/33333333-3333-4333-8333-333333333333');
    expect(req.request.body).toEqual({ status: 'DISABLED' });
    req.flush(makeAdmin({ status: 'DISABLED' }));
    await new Promise((r) => setTimeout(r));
    expect(close).toHaveBeenCalledWith('Le compte de Mireille KABEYA est désactivé.');
  });

  it('e-mail non parti (D37) : la fenêtre se ferme avec une alerte, pas un succès', async () => {
    const { http, close, click, settle } = await setup(
      makeAdmin({ status: 'INVITED', canDelete: true }),
    );
    await click("Renvoyer l'invitation");
    http
      .expectOne('/api/admin/admins/33333333-3333-4333-8333-333333333333/resend-invite')
      .flush({ ...makeAdmin({ status: 'INVITED' }), emailSent: false });
    await settle();
    expect(close).toHaveBeenCalledWith({
      alert: expect.stringContaining("L'e-mail d'invitation n'a pas pu partir"),
    });
  });

  it("affiche l'erreur de l'API et revient aux actions", async () => {
    const { http, close, click, settle } = await setup(
      makeAdmin({ status: 'INVITED', canDelete: true }),
    );
    await click("Renvoyer l'invitation");
    http
      .expectOne('/api/admin/admins/33333333-3333-4333-8333-333333333333/resend-invite')
      .flush(
        { error: { code: 'INVITATION_NOT_PENDING', message: 'Déjà acceptée.' } },
        { status: 409, statusText: 'Conflict' },
      );
    await settle();
    expect(close).not.toHaveBeenCalled();
    expect(TestBed.inject(SnackbarService).current()).toMatchObject({
      kind: 'error',
      text: 'Déjà acceptée.',
    });
  });
});
