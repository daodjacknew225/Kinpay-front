import { TestBed } from '@angular/core/testing';
import { SnackbarComponent } from './snackbar.component';
import { SNACKBAR_DURATION_MS, SnackbarService } from './snackbar.service';

describe('Snackbar', () => {
  afterEach(() => vi.useRealTimers());

  it('affiche le message puis le retire après 2 secondes', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(SnackbarComponent);
    const service = TestBed.inject(SnackbarService);
    const el = fixture.nativeElement as HTMLElement;

    service.success('Devise XOF désactivée.');
    fixture.detectChanges();
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Devise XOF désactivée.');
    expect(el.querySelector('.snackbar--success')).not.toBeNull();
    expect(SNACKBAR_DURATION_MS).toBe(2000);

    vi.advanceTimersByTime(1999);
    expect(service.current()).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(service.current()).toBeNull();
    fixture.detectChanges();
    expect(el.querySelector('.snackbar')).toBeNull();
  });

  it('un nouveau message remplace le précédent et repart pour 2 secondes', () => {
    vi.useFakeTimers();
    const service = TestBed.inject(SnackbarService);
    service.success('Premier');
    vi.advanceTimersByTime(1500);
    service.success('Second');
    vi.advanceTimersByTime(1500);
    expect(service.current()?.text).toBe('Second');
    vi.advanceTimersByTime(500);
    expect(service.current()).toBeNull();
  });

  it('le bouton « Fermer le message » le retire tout de suite', () => {
    const fixture = TestBed.createComponent(SnackbarComponent);
    const service = TestBed.inject(SnackbarService);
    service.success('Enregistré.');
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[aria-label="Fermer le message"]')!
      .click();
    expect(service.current()).toBeNull();
  });
});
