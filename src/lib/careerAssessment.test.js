/**
 * Persistencia y lectura del avance de carrera con expectativas sostenidas
 * (HU-0024): `getPersonLevelProgress` y `saveLevelAssessment` preservan y
 * protegen `sustainedMet` en los cierres.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const state = vi.hoisted(() => ({
  storedDoc: null,
  written: [],
  claims: [],
}));

vi.mock('./firebase.js', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...segments) => ({ path: segments.join('/') }),
  collection: (_db, ...segments) => ({ path: segments.join('/') }),
  getDoc: async () => ({
    exists: () => state.storedDoc !== null,
    data: () => state.storedDoc,
  }),
  getDocs: async () => ({ docs: [] }),
  setDoc: async () => {},
  serverTimestamp: () => 'SERVER_TS',
  runTransaction: async (_db, fn) => {
    const tx = {
      get: async () => ({
        exists: () => state.storedDoc !== null,
        data: () => state.storedDoc,
      }),
      set: (ref, data) => {
        state.written.push({ ref, data });
        state.storedDoc = data;
      },
    };
    return fn(tx);
  },
}));
vi.mock('./careerClaims.js', () => ({
  listClaims: async () => state.claims,
}));

const { getPersonLevelProgress, saveLevelAssessment } = await import('./careerAssessment.js');

const framework = {
  levels: [
    { id: 'l1', code: 'L1', trackId: 'ic', order: 1 },
    { id: 'l2', code: 'L2', trackId: 'ic', order: 2 },
  ],
  dimensions: [
    { id: 'tech', name: 'Técnica', order: 1 },
    { id: 'product', name: 'Producto', order: 2 },
  ],
  expectations: [
    { levelId: 'l2', dimensionId: 'tech', text: 'Diseña', weight: 3, kind: 'sustained' },
    { levelId: 'l2', dimensionId: 'product', text: 'Prioriza', weight: 2, kind: 'achievement' },
  ],
};

const person = { id: 'p-1', levelId: 'l1', careerReviewers: { firstUid: 'u-em', secondUid: null } };
const autor = { uid: 'u-em', name: 'Eva EM' };

describe('careerAssessment · sustainedMet y sustainedPending (HU-0024)', () => {
  beforeEach(() => {
    state.storedDoc = null;
    state.written = [];
    state.claims = [
      { levelId: 'l2', dimensionId: 'tech', status: 'claimed', reviews: { first: { decision: 'accept' } } },
      { levelId: 'l2', dimensionId: 'product', status: 'claimed', reviews: { first: { decision: 'accept' } } },
    ];
  });

  it('getPersonLevelProgress devuelve sustainedPending no vacío con un cierre y vacío con dos cierres seguidos', async () => {
    state.storedDoc = {
      levelId: 'l2',
      byDimension: {},
      closures: [
        { at: '2026-09-01T08:00:00Z', earned: 5, total: 5, pct: 100, by: autor, sustainedMet: ['tech'] },
      ],
    };
    const conUno = await getPersonLevelProgress(person, framework);
    expect(conUno.sustainedPending).toEqual(['tech']);
    expect(conUno.readyToPromote).toBe(false);

    state.storedDoc = {
      levelId: 'l2',
      byDimension: {},
      closures: [
        { at: '2026-09-01T08:00:00Z', earned: 5, total: 5, pct: 100, by: autor, sustainedMet: ['tech'] },
        { at: '2026-10-01T08:00:00Z', earned: 5, total: 5, pct: 100, by: autor, sustainedMet: ['tech'] },
      ],
    };
    const conDos = await getPersonLevelProgress(person, framework);
    expect(conDos.sustainedPending).toEqual([]);
    expect(conDos.readyToPromote).toBe(true);
  });

  it('saveLevelAssessment persiste sustainedMet saneado y rechaza alterarlo en cierres existentes', async () => {
    const inicial = {
      levelId: 'l2',
      byDimension: {},
      closures: [
        { at: '2026-09-01T08:00:00Z', earned: 5, total: 5, pct: 100, by: autor, sustainedMet: ['tech', null, ''] },
      ],
    };
    await saveLevelAssessment('p-1', 'l2', inicial, autor);
    expect(state.written).toHaveLength(1);
    expect(state.written[0].data.closures[0].sustainedMet).toEqual(['tech']);

    const manipulado = {
      levelId: 'l2',
      byDimension: {},
      closures: [
        { at: '2026-09-01T08:00:00Z', earned: 5, total: 5, pct: 100, by: autor, sustainedMet: [] },
      ],
    };
    await expect(saveLevelAssessment('p-1', 'l2', manipulado, autor)).rejects.toThrow(/no se puede modificar/);
  });
});
