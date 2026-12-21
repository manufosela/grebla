import { describe, it, expect } from 'vitest';
import { levelCompletion, levelProgressFor } from './levelProgress.js';

const framework = {
  id: 'engineering',
  name: 'Test',
  tracks: [],
  levels: [
    { id: 'l1', code: 'L1', title: 'Uno', trackId: '', order: 1, description: '', typicalProfile: '', branchesFrom: null },
    { id: 'l2', code: 'L2', title: 'Dos', trackId: '', order: 2, description: '', typicalProfile: '', branchesFrom: null },
  ],
  disciplines: [],
  dimensions: [
    { id: 'tech', name: 'Técnica', order: 1, description: '' },
    { id: 'product', name: 'Producto', order: 2, description: '' },
  ],
  expectations: [
    { levelId: 'l2', dimensionId: 'tech', text: 'Diseña', weight: 1, kind: 'sustained', needsOpportunity: true },
    { levelId: 'l2', dimensionId: 'product', text: 'Prioriza', weight: 1 },
  ],
  addendums: [],
};

describe('levelCompletion · mapa noOpportunity (HU-0022)', () => {
  it('solo el valor true marca sin oportunidad; false no cuenta', () => {
    const c = levelCompletion(framework, 'l2', {}, { tech: false });
    expect(c.noOpportunityMissing).toEqual([]);
    expect(c.missing.find((m) => m.id === 'tech').noOpportunity).toBe(false);
  });

  it('una marca sobre una expectativa que no necesita oportunidad se ignora', () => {
    const c = levelCompletion(framework, 'l2', {}, { product: true });
    expect(c.noOpportunityMissing).toEqual([]);
    expect(c.missing.find((m) => m.id === 'product').noOpportunity).toBe(false);
  });

  it('la marca no altera earned, total, pct ni readyToPromote', () => {
    const person = { levelId: 'l1' };
    const base = levelProgressFor({ person, framework, marks: { product: true } });
    const marked = levelProgressFor({ person, framework, marks: { product: true }, noOpportunity: { tech: true } });
    expect([marked.earned, marked.total, marked.pct, marked.readyToPromote])
      .toEqual([base.earned, base.total, base.pct, base.readyToPromote]);
    expect(marked.noOpportunityMissing).toEqual(['tech']);
  });
});
