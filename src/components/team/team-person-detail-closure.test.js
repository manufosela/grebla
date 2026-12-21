/**
 * <team-person-detail> al cerrar una valoración (_saveProgress(true)):
 * debe construir el cierre con sustainedMet para las expectativas sostenidas
 * cumplidas del nivel siguiente (HU-0024).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const assess = vi.hoisted(() => ({
  getLevelAssessment: vi.fn(),
  saveLevelAssessment: vi.fn(),
  listLevelAssessments: vi.fn(),
  getPersonSubLevel: vi.fn(),
}));
vi.mock('../../lib/careerAssessment.js', () => assess);
vi.mock('../../lib/auth.js', () => ({
  getCurrentUser: () => ({ uid: 'u-em', displayName: 'Eva EM' }),
}));

const { TeamPersonDetail } = await import('./team-person-detail.js');

describe('<team-person-detail> · cierre con sustainedMet (HU-0024)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    assess.saveLevelAssessment.mockResolvedValue();
  });

  it('_saveProgress(true) guarda en el cierre sustainedMet con las sostenidas cumplidas del nivel', async () => {
    const framework = {
      levels: [
        { id: 'l1', code: 'L1', trackId: 'ic', order: 1 },
        { id: 'l2', code: 'L2', trackId: 'ic', order: 2 },
      ],
      dimensions: [
        { id: 'tech', name: 'Técnica', order: 1 },
        { id: 'product', name: 'Producto', order: 2 },
        { id: 'execution', name: 'Ejecución', order: 3 },
      ],
      expectations: [
        { levelId: 'l2', dimensionId: 'tech', text: 'Diseña', weight: 3, kind: 'sustained' },
        { levelId: 'l2', dimensionId: 'product', text: 'Prioriza', weight: 2, kind: 'achievement' },
        { levelId: 'l2', dimensionId: 'execution', text: 'Entrega', weight: 1, kind: 'sustained' },
      ],
    };

    const instance = Object.assign(Object.create(TeamPersonDetail.prototype), {
      requestUpdate: () => {},
      person: { id: 'p-1', levelId: 'l1' },
      framework,
      _progressDraft: {
        levelId: 'l2',
        byDimension: {
          tech: { meets: true, note: '', by: null, at: null },
          product: { meets: true, note: '', by: null, at: null },
          execution: { meets: false, note: '', by: null, at: null },
        },
        closures: [],
      },
    });

    await TeamPersonDetail.prototype._saveProgress.call(instance, true);

    expect(assess.saveLevelAssessment).toHaveBeenCalledTimes(1);
    const [personId, levelId, saved] = assess.saveLevelAssessment.mock.calls[0];
    expect([personId, levelId]).toEqual(['p-1', 'l2']);
    expect(saved.closures).toHaveLength(1);
    expect(saved.closures[0].sustainedMet).toEqual(['tech']);
    expect([saved.closures[0].earned, saved.closures[0].total]).toEqual([5, 6]);
  });
});
