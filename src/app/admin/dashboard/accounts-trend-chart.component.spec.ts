import { TestBed } from '@angular/core/testing';
import { AccountsTrendChartComponent } from './accounts-trend-chart.component';
import type { TrendPoint } from './accounts-trend-chart.component';

async function setup(points: TrendPoint[]) {
  const fixture = TestBed.createComponent(AccountsTrendChartComponent);
  fixture.componentRef.setInput('points', points);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const settle = () => fixture.whenStable();
  const frame = el.querySelector<HTMLElement>('.trend__frame')!;
  const key = async (k: string) => {
    frame.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    await settle();
  };
  /** Texte de l'infobulle, ses lignes séparées par une espace. */
  const tooltip = () => {
    const box = el.querySelector('.trend__tooltip');
    if (!box) return null;
    return [...box.children]
      .map((c) => c.textContent ?? '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  };
  return { fixture, el, settle, frame, key, tooltip };
}

/** 7 jours, du 28/11 au 04/12/2026 : 40 comptes, puis +3, +0, +2… */
const WEEK: TrendPoint[] = [
  { date: '2026-11-28', total: 40, added: 1 },
  { date: '2026-11-29', total: 43, added: 3 },
  { date: '2026-11-30', total: 43, added: 0 },
  { date: '2026-12-01', total: 45, added: 2 },
  { date: '2026-12-02', total: 46, added: 1 },
  { date: '2026-12-03', total: 46, added: 0 },
  { date: '2026-12-04', total: 49, added: 3 },
];

function month(): TrendPoint[] {
  const end = Date.UTC(2026, 11, 4);
  return Array.from({ length: 30 }, (_, i) => ({
    date: new Date(end - (29 - i) * 86_400_000).toISOString().slice(0, 10),
    total: 10 + i,
    added: 1,
  }));
}

describe('AccountsTrendChartComponent', () => {
  it('courbe et aire d’une seule série, graduations rondes, valeur du dernier jour', async () => {
    const { el } = await setup(WEEK);
    const paths = el.querySelectorAll('svg path');
    expect(paths).toHaveLength(2);
    expect(paths[1]!.getAttribute('stroke')).toBe('#1d5bd6');
    expect(paths[1]!.getAttribute('d')?.match(/[ML]/g)).toHaveLength(7);

    const ticks = [...el.querySelectorAll('.trend__tick')].map((t) => t.textContent?.trim());
    // Maximum 49 : graduations 0, 20, 40, 60 ; une date par jour sur 7 jours
    expect(ticks.slice(0, 4)).toEqual(['0', '20', '40', '60']);
    expect(ticks.slice(4)).toHaveLength(7);
    expect(ticks.at(-1)).toBe('4 déc.');

    expect(el.querySelector('.trend__end')?.textContent?.trim()).toBe('49');
    // Sur 7 jours, chaque jour a son point
    expect(el.querySelectorAll('circle')).toHaveLength(7);
  });

  it('sur 30 jours : une date par semaine, seul le dernier point marqué', async () => {
    const { el } = await setup(month());
    const dates = [...el.querySelectorAll('.trend__tick')]
      .map((t) => t.textContent?.trim())
      .filter((t) => /[a-z]/.test(t ?? ''));
    expect(dates).toEqual(['6 nov.', '13 nov.', '20 nov.', '27 nov.', '4 déc.']);
    expect(el.querySelectorAll('circle')).toHaveLength(1);
  });

  it('clavier : détail du jour (total et inscrits), annoncé aux lecteurs d’écran', async () => {
    const { el, frame, key, tooltip, settle } = await setup(WEEK);
    expect(tooltip()).toBeNull();

    frame.dispatchEvent(new FocusEvent('focus'));
    await settle();
    expect(tooltip()).toBe('Vendredi 4 décembre 49 comptes +3 inscrits ce jour');
    expect(el.querySelector('.trend__cross')).not.toBeNull();
    // L'infobulle donne la valeur : l'étiquette du dernier jour s'efface
    expect(el.querySelector('.trend__end')).toBeNull();

    await key('ArrowLeft');
    expect(tooltip()).toBe('Jeudi 3 décembre 46 comptes Aucune inscription');
    expect(el.querySelector('[aria-live]')?.textContent).toBe(
      'Jeudi 3 décembre : 46 comptes, 0 inscrit ce jour.',
    );

    await key('Home');
    expect(tooltip()).toContain('Samedi 28 novembre');
    await key('ArrowLeft');
    expect(tooltip()).toContain('Samedi 28 novembre');

    await key('Escape');
    expect(tooltip()).toBeNull();
    expect(el.querySelector('.trend__end')).not.toBeNull();
  });

  it('« Voir le tableau » : chaque jour, du plus récent au plus ancien', async () => {
    const { el, settle } = await setup(WEEK);
    el.querySelector<HTMLButtonElement>('.trend__toggle')!.click();
    await settle();
    const rows = [...el.querySelectorAll('tbody tr')].map((r) =>
      [...(r as HTMLTableRowElement).cells].map((c) => c.textContent?.trim()),
    );
    expect(rows).toHaveLength(7);
    expect(rows[0]).toEqual(['Vendredi 4 décembre', '49', '3']);
    expect(rows[6]).toEqual(['Samedi 28 novembre', '40', '1']);
    expect(el.querySelector('.trend__toggle')?.textContent?.trim()).toBe('Masquer le tableau');
  });

  it('sans compte : axe de 0 à 4, courbe au ras de l’axe', async () => {
    const { el } = await setup(WEEK.map((p) => ({ ...p, total: 0, added: 0 })));
    const ticks = [...el.querySelectorAll('.trend__tick')].map((t) => t.textContent?.trim());
    expect(ticks.slice(0, 5)).toEqual(['0', '1', '2', '3', '4']);
    expect(el.querySelector('.trend__end')?.textContent?.trim()).toBe('0');
  });
});
