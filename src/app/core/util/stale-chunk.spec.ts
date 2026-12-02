import { isStaleChunkError, reloadOnStaleChunk } from './stale-chunk';

describe('reloadOnStaleChunk', () => {
  beforeEach(() => sessionStorage.clear());

  it('reconnaît un fichier de page introuvable après un déploiement', () => {
    expect(
      isStaleChunkError(
        new TypeError('Failed to fetch dynamically imported module: https://x/chunk-ABC.js'),
      ),
    ).toBe(true);
    expect(isStaleChunkError(new Error('Importing a module script failed.'))).toBe(true);
    expect(isStaleChunkError(new Error('Autre erreur'))).toBe(false);
  });

  it('recharge la page demandée, une seule fois par période de 30 s', () => {
    const reload = vi.fn();
    const event = {
      url: '/admin/administrateurs',
      error: new TypeError('Failed to fetch dynamically imported module'),
    };
    expect(reloadOnStaleChunk(event, reload, 1_000_000)).toBe(true);
    expect(reload).toHaveBeenCalledWith('/admin/administrateurs');
    expect(reloadOnStaleChunk(event, reload, 1_010_000)).toBe(false);
    expect(reloadOnStaleChunk(event, reload, 1_040_000)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('ignore les autres erreurs de navigation', () => {
    const reload = vi.fn();
    expect(reloadOnStaleChunk({ url: '/admin', error: new Error('Refusé') }, reload)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});
