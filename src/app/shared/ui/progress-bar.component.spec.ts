import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { loadingInterceptor } from '../../core/loading/loading.interceptor';
import { LoadingService } from '../../core/loading/loading.service';
import { ProgressBarComponent } from './progress-bar.component';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(withInterceptors([loadingInterceptor])),
      provideHttpClientTesting(),
    ],
  });
  const fixture = TestBed.createComponent(ProgressBarComponent);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    el,
    http: TestBed.inject(HttpClient),
    backend: TestBed.inject(HttpTestingController),
    loading: TestBed.inject(LoadingService),
  };
}

describe('Barre de progression', () => {
  it('apparaît pendant une requête lente et disparaît à la réponse', async () => {
    const { fixture, el, http, backend, loading } = await setup();
    http.get('/api/admin/me').subscribe();
    expect(loading.active()).toBe(true);
    await wait(200);
    await fixture.whenStable();
    expect(el.querySelector('.progress')).not.toBeNull();
    expect(el.getAttribute('aria-hidden')).toBe('true');

    backend.expectOne('/api/admin/me').flush({});
    await fixture.whenStable();
    expect(loading.active()).toBe(false);
    expect(el.querySelector('.progress')).toBeNull();
  });

  it('ne clignote pas pour une réponse rapide', async () => {
    const { fixture, el, http, backend } = await setup();
    http.get('/api/admin/me').subscribe();
    backend.expectOne('/api/admin/me').flush({});
    await wait(200);
    await fixture.whenStable();
    expect(el.querySelector('.progress')).toBeNull();
  });

  it('une erreur arrête aussi le chargement', async () => {
    const { http, backend, loading } = await setup();
    http.get('/api/admin/me').subscribe({ error: () => undefined });
    backend.expectOne('/api/admin/me').flush(null, { status: 500, statusText: 'Erreur' });
    expect(loading.active()).toBe(false);
  });
});
