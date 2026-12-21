/**
 * Persistencia y lectura de la marca «sin oportunidad» (HU-0030):
 * - `getPersonLevelProgress` pasa `noOpportunity` a `levelProgressFor` sin alterar
 *   `earned`, `pct` ni `readyToPromote`.
 * - `saveLevelAssessment` solo modifica `noOpportunity` con `{ base }` (fusión a
 *   tres bandas dentro de la transacción); sin `base` o sin campo `noOpportunity`,
 *   conserva intacto el mapa del servidor.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { normalizeLevelAssessment, setNoOpportunity } from '../tools/career/data/levelAssessment.js';

const state = vi.hoisted(() => ({
  storedDoc: null, written: [], claims: [], txCount: 0, beforeTxGet: null,
}));

const snap = () => ({
  exists: () => state.storedDoc !== null,
  data: () => (state.storedDoc ? structuredClone(state.storedDoc) : null),
});

vi.mock('./firebase.js', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...segments) => ({ path: segments.join('/') }),
  collection: (_db, ...segments) => ({ path: segments.join('/') }),
  getDoc: async () => snap(),
  getDocs: async () => ({ docs: [] }),
  setDoc: async () => {},
  serverTimestamp: () => 'SERVER_TS',
  runTransaction: async (_db, fn) => {
    state.txCount += 1;
    const tx = {
      get: async () => {
        const hook = state.beforeTxGet;
        state.beforeTxGet = null;
        if (hook) hook();
        return snap();
      },
      set: (ref, data) => {
        state.written.push({ ref, data });
        state.storedDoc = structuredClone(data);
      },
    };
    return fn(tx);
  },
}));
vi.mock('./careerClaims.js', () => ({ listClaims: async () => state.claims }));

const { getLevelAssessment, getPersonLevelProgress, saveLevelAssessment } = await import('./careerAssessment.js');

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
    { levelId: 'l2', dimensionId: 'tech', text: 'Diseña', weight: 3, kind: 'achievement', needsOpportunity: true },
    { levelId: 'l2', dimensionId: 'product', text: 'Prioriza', weight: 2, kind: 'achievement', needsOpportunity: false },
    { levelId: 'l2', dimensionId: 'execution', text: 'Lidera entregas', weight: 5, kind: 'achievement', needsOpportunity: true },
  ],
};

const person = { id: 'p-1', levelId: 'l1', careerReviewers: { firstUid: 'u-em', secondUid: null } };
const autor = { uid: 'u-em', name: 'Eva EM' };
const head = { uid: 'u-head', name: 'Hache' };
const emAt1 = { by: autor, at: '2026-10-01T08:00:00Z' };
const emAt2 = { by: autor, at: '2026-10-02T08:00:00Z' };
const headAt1 = { by: head, at: '2026-10-01T09:00:00Z' };
const headAt2 = { by: head, at: '2026-10-02T09:00:00Z' };

const acceptedClaim = (dimensionId) => ({
  levelId: 'l2', dimensionId, status: 'claimed', reviews: { first: { decision: 'accept' } },
});
const docWith = (noOpportunity, closures = []) => ({ levelId: 'l2', byDimension: {}, closures, noOpportunity });

beforeEach(() => {
  state.storedDoc = null;
  state.written = [];
  state.claims = [];
  state.txCount = 0;
  state.beforeTxGet = null;
});

describe('getPersonLevelProgress · noOpportunity (HU-0030)', () => {
  it('pasa noOpportunity a levelProgressFor sin cambiar earned, total, pct ni readyToPromote', async () => {
    state.claims = [acceptedClaim('product')];
    state.storedDoc = docWith({});
    const sinMarca = await getPersonLevelProgress(person, framework);

    state.storedDoc = docWith({ tech: emAt1 });
    const conMarca = await getPersonLevelProgress(person, framework);
    expect(conMarca.noOpportunityMissing).toEqual(['tech']);
    expect(conMarca.missing.find((m) => m.id === 'tech').noOpportunity).toBe(true);
    expect(conMarca.missing.find((m) => m.id === 'execution').noOpportunity).toBe(false);
    expect({ earned: conMarca.earned, total: conMarca.total, pct: conMarca.pct, readyToPromote: conMarca.readyToPromote })
      .toEqual({ earned: sinMarca.earned, total: sinMarca.total, pct: sinMarca.pct, readyToPromote: sinMarca.readyToPromote });

    // Aunque solo quede pendiente la marcada «sin oportunidad», no sube pct ni promociona.
    state.claims = [acceptedClaim('product'), acceptedClaim('execution')];
    const unicaPendiente = await getPersonLevelProgress(person, framework);
    expect(unicaPendiente).toMatchObject({ earned: 7, total: 10, pct: 70, readyToPromote: false, noOpportunityMissing: ['tech'] });
  });

  it('ignora dimensiones sin needsOpportunity o ya cumplidas y tolera documentos sin noOpportunity', async () => {
    state.claims = [acceptedClaim('execution')];
    state.storedDoc = docWith({ product: emAt1, execution: emAt1 });
    const filtrada = await getPersonLevelProgress(person, framework);
    expect(filtrada).toMatchObject({ earned: 5, pct: 50, readyToPromote: false, noOpportunityMissing: [] });
    expect(filtrada.missing.find((m) => m.id === 'product').noOpportunity).toBe(false);

    for (const doc of [{ levelId: 'l2', byDimension: {}, closures: [] }, null]) {
      state.storedDoc = doc;
      const p = await getPersonLevelProgress(person, framework);
      expect(p.noOpportunityMissing).toEqual([]);
      expect(p.missing.every((m) => m.noOpportunity === false)).toBe(true);
    }
  });
});

describe('saveLevelAssessment · noOpportunity y fusión con base (HU-0030)', () => {
  it('sin base conserva intacto el noOpportunity del servidor sea cual sea el del llamante', async () => {
    state.storedDoc = docWith({ execution: headAt1 });

    await saveLevelAssessment('p-1', 'l2', docWith({ tech: emAt2 }), autor);
    expect(state.written[0].data.noOpportunity).toEqual({ execution: headAt1 });

    await saveLevelAssessment('p-1', 'l2', normalizeLevelAssessment(null, 'l2'), autor, {});
    expect(state.written[1].data.noOpportunity).toEqual({ execution: headAt1 });

    await saveLevelAssessment('p-1', 'l2', { levelId: 'l2', byDimension: {}, closures: [] }, autor);
    expect(state.written[2].data.noOpportunity).toEqual({ execution: headAt1 });

    state.storedDoc = null;
    await saveLevelAssessment('p-1', 'l2', docWith({ tech: emAt1 }), autor);
    expect(state.written[3].data.noOpportunity).toEqual({});
  });

  it('sin campo noOpportunity, con base, no borra las marcas del servidor que el llamante no tocó', async () => {
    state.storedDoc = docWith({ tech: emAt1 });
    const base = await getLevelAssessment('p-1', 'l2');
    state.storedDoc = docWith({ tech: emAt1, execution: headAt1 });

    await saveLevelAssessment('p-1', 'l2', { levelId: 'l2', byDimension: {}, closures: [] }, autor, { base });

    expect(state.written).toHaveLength(1);
    expect(state.written[0].data.noOpportunity).toEqual({ tech: emAt1, execution: headAt1 });
  });

  it('con { base } fusiona adiciones, cambios y borrados del llamante conservando lo no tocado del servidor', async () => {
    state.storedDoc = docWith({ tech: emAt1, product: emAt1, execution: emAt1, culture: emAt1 });
    const base = await getLevelAssessment('p-1', 'l2');

    // Otro líder borra product, cambia culture y añade leadership.
    state.storedDoc = docWith({ tech: emAt1, execution: emAt1, culture: headAt2, leadership: headAt1 });

    let next = setNoOpportunity(base, 'tech', true, emAt2);
    next = setNoOpportunity(next, 'execution', false);
    next = setNoOpportunity(next, 'delivery', true, emAt2);
    await saveLevelAssessment('p-1', 'l2', { ...next, noOpportunity: { ...next.noOpportunity, roto: 'basura' } }, autor, { base });

    expect(state.written).toHaveLength(1);
    expect(state.written[0].data.noOpportunity).toEqual({
      tech: emAt2, culture: headAt2, leadership: headAt1, delivery: emAt2,
    });
  });

  it('fusiona dentro de la transacción contra tx.get y sigue rechazando recortar cierres', async () => {
    const cierre = { at: '2026-09-01T08:00:00Z', earned: 5, total: 10, pct: 50, by: autor, sustainedMet: [] };
    state.storedDoc = docWith({}, [cierre]);
    const base = await getLevelAssessment('p-1', 'l2');

    // Cambio concurrente justo al entrar en tx.get.
    state.beforeTxGet = () => { state.storedDoc = docWith({ execution: headAt1 }, [cierre]); };
    await saveLevelAssessment('p-1', 'l2', setNoOpportunity(base, 'tech', true, emAt1), autor, { base });

    expect(state.txCount).toBe(1);
    expect(state.written[0].data.noOpportunity).toEqual({ execution: headAt1, tech: emAt1 });

    const recortada = setNoOpportunity({ ...base, closures: [] }, 'tech', true, emAt1);
    await expect(saveLevelAssessment('p-1', 'l2', recortada, autor, { base })).rejects.toThrow(/no se borran/);
    expect(state.written).toHaveLength(1);
  });
});
