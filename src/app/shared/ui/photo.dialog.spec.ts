import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { PhotoDialog } from './photo.dialog';
import type { PhotoDialogData } from './photo.dialog';
import { SnackbarService } from './snackbar.service';

async function setup(photoUrl: string | null = null) {
  const close = vi.fn();
  const upload = vi.fn().mockResolvedValue({});
  const remove = vi.fn().mockResolvedValue(undefined);
  const data: PhotoDialogData = {
    title: 'Ma photo',
    name: 'Chadrack KALUME',
    photoUrl,
    upload,
    remove,
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: DIALOG_DATA, useValue: data },
      { provide: DialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(PhotoDialog);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  const pick = async (file: File) => {
    const input = el.querySelector<HTMLInputElement>('#ph-input')!;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  return { el, close, upload, remove, settle, pick };
}

describe('PhotoDialog', () => {
  it('sans photo : initiales, « Choisir une photo » ; l’image choisie est envoyée', async () => {
    const { el, close, upload, pick } = await setup();
    expect(el.querySelector('kp-avatar')?.textContent?.trim()).toBe('CK');
    expect(el.textContent).toContain('Choisir une photo');
    expect(el.textContent).not.toContain('Retirer la photo');
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'moi.jpg', { type: 'image/jpeg' });
    await pick(file);
    // Hors navigateur, la réduction échoue : la photo d'origine est envoyée
    expect(upload).toHaveBeenCalledWith(file);
    expect(close).toHaveBeenCalledWith('Photo enregistrée.');
  });

  it('avec une photo : « Retirer la photo »', async () => {
    const { el, close, remove, settle } = await setup('/api/files/a.jpg');
    expect(el.querySelector('kp-avatar img')?.getAttribute('src')).toBe('/api/files/a.jpg');
    [...el.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.trim() === 'Retirer la photo')!
      .click();
    await settle();
    expect(remove).toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith('Photo retirée.');
  });

  it('refuse un format non pris en charge sans rien envoyer', async () => {
    const { upload, close, pick } = await setup();
    await pick(new File(['GIF89a'], 'moi.gif', { type: 'image/gif' }));
    expect(upload).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    expect(TestBed.inject(SnackbarService).current()?.text).toContain('JPEG, PNG ou WebP');
  });
});
