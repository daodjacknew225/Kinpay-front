import { TestBed } from '@angular/core/testing';
import type { DashboardSignupDayDto } from '../../domain';
import { makeSignups } from '../../testing/fixtures';
import { SignupsChartComponent } from './signups-chart.component';

async function setup(days: DashboardSignupDayDto[]) {
  const fixture = TestBed.createComponent(SignupsChartComponent);
  fixture.componentRef.setInput('days', days);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const settle = () => fixture.whenStable();
  const frame = el.querySelector<HTMLElement>('.chart__frame')!;
  const key = async (k: string) => {
    frame.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    await settle();
  };
  /** Texte de l'infobulle, ses lignes séparées par une espace. */
  const tooltip = () => {
    const box = el.querySelector('.chart__tooltip');
    if (!box) return null;
    return [...box.children]
      .map((c) => c.textContent ?? '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  };
  return { fixture, el, settle, frame, key, tooltip };
}

// 04/12/2026 (aujourd'hui) : 3 clients et 1 agent ; 25/11 : 2 marchands ; 20/11 : 9 clients
const DAYS = makeSignups({
  29: { clients: 3, agents: 1 },
  20: { merchants: 2 },
  15: { clients: 9 },
});

describe('SignupsChartComponent', () => {
  it('légende avec le total de chaque type ; colonnes empilées dans l’ordre des types', async () => {
    const { el } = await setup(DAYS);
    const legend = [...el.querySelectorAll('.chart__legend li')].map((li) =>
      li.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(legend).toEqual(['Clients 12', 'Agents 1', 'Marchands 2']);

    const columns = el.querySelectorAll('svg g');
    expect(columns).toHaveLength(30);
    // Aujourd'hui : clients en bas (bleu) puis agents (orange) ; une colonne vide ne dessine rien
    const today = [...columns[29]!.querySelectorAll('path')].map((p) => p.getAttribute('fill'));
    expect(today).toEqual(['#1d5bd6', '#f47230']);
    expect(columns[0]!.querySelectorAll('path')).toHaveLength(0);

    // Axe : graduations rondes au-delà du maximum (9) ; repères de date tous les 7 jours
    const ticks = [...el.querySelectorAll('.chart__tick')].map((t) => t.textContent?.trim());
    expect(ticks.slice(0, 3)).toEqual(['0', '5', '10']);
    expect(ticks.slice(3)).toEqual(['6 nov.', '13 nov.', '20 nov.', '27 nov.', 'Auj.']);
  });

  it('survol ou clavier : détail du jour (chaque type et le total), lu par les lecteurs d’écran', async () => {
    const { el, frame, key, tooltip, settle } = await setup(DAYS);
    expect(tooltip()).toBeNull();

    el.querySelectorAll('.chart__hit')[20]!.dispatchEvent(new Event('pointerenter'));
    await settle();
    expect(tooltip()).toBe('Mercredi 25 novembre 0 Clients 0 Agents 2 Marchands Total 2');
    // Les autres colonnes s'estompent
    expect(el.querySelectorAll('.chart__col--dim')).toHaveLength(29);

    frame.dispatchEvent(new Event('pointerleave'));
    await settle();
    expect(tooltip()).toBeNull();

    frame.dispatchEvent(new Event('focus'));
    await settle();
    expect(tooltip()).toContain('Vendredi 4 décembre');
    expect(el.querySelector('[aria-live]')?.textContent).toContain(
      'Vendredi 4 décembre : 4 inscriptions (Clients 3, Agents 1, Marchands 0).',
    );
    await key('ArrowLeft');
    expect(tooltip()).toContain('Jeudi 3 décembre');
    await key('Home');
    expect(tooltip()).toContain('Jeudi 5 novembre');
    await key('ArrowLeft'); // reste sur le premier jour
    expect(tooltip()).toContain('Jeudi 5 novembre');
    await key('Escape');
    expect(tooltip()).toBeNull();
  });

  it('« Voir le tableau » : tous les jours, du plus récent au plus ancien', async () => {
    const { el, settle } = await setup(DAYS);
    const toggle = el.querySelector<HTMLButtonElement>('.chart__toggle')!;
    expect(el.querySelector('.chart__table')).toBeNull();
    toggle.click();
    await settle();
    const rows = el.querySelectorAll('.chart__table tbody tr');
    expect(rows).toHaveLength(30);
    const cells = [...(rows[0] as HTMLTableRowElement).cells].map((c) => c.textContent?.trim());
    expect(cells).toEqual(['Vendredi 4 décembre', '3', '1', '0', '4']);
    expect(toggle.textContent?.trim()).toBe('Masquer le tableau');
  });

  it('aucune inscription : message dans le graphique', async () => {
    const { el } = await setup(makeSignups());
    expect(el.querySelector('.chart__empty')?.textContent).toContain('Aucune inscription');
    expect(el.querySelectorAll('svg path')).toHaveLength(0);
  });
});
