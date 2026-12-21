import { describe, it, expect } from 'vitest';
import {
  normalizeLevelAssessment, normalizeClosure, markDimension, marksOf,
  closeAssessment, closureHistory, lastClosure, assertAppendOnlyClosures,
  setNoOpportunity, mergeNoOpportunity,
} from './levelAssessment.js';

/**
 * Valoración de una persona contra UN nivel concreto (RMR-PCS-0044 · F2): las
 * marcas son binarias y llevan autor, y cada cierre deja una entrada que no se
 * reescribe — es lo que permite exigir el 80 % «sostenido».
 */
const autor = { uid: 'u-em', name: 'Eva EM' };
const head = { uid: 'u-head', name: 'Hache' };

describe('normalizeLevelAssessment', () => {
  it('sin documento devuelve una valoración vacía de ese nivel', () => {
    expect(normalizeLevelAssessment(null, 'l2')).toEqual({
      levelId: 'l2', byDimension: {}, closures: [], noOpportunity: {},
    });
  });

  it('descarta marcas que no son objetos y cierres sin fecha o sin pesos', () => {
    const raw = {
      levelId: 'l2',
      byDimension: { tech: { meets: true }, roto: 'sí', product: { meets: 'no' } },
      closures: [{ at: '2026-09-01T10:00:00Z', earned: 3, total: 10, pct: 30 }, { earned: 5, total: 10 }, null],
    };
    const a = normalizeLevelAssessment(raw, 'l2');
    expect(Object.keys(a.byDimension)).toEqual(['tech', 'product']);
    expect(a.byDimension.product.meets).toBe(false); // lo que no es true, no cumple
    expect(a.closures).toHaveLength(1);
  });

  it('manda el nivel PEDIDO, y un documento que dice ser de otro nivel se rechaza', () => {
    expect(normalizeLevelAssessment({}, 'l2').levelId).toBe('l2');
    expect(normalizeLevelAssessment({ levelId: 'l2' }, 'l2').levelId).toBe('l2');
    expect(() => normalizeLevelAssessment({ levelId: 'l3' }, 'l2')).toThrow(/dice ser de l3/);
  });
});

describe('markDimension', () => {
  const base = normalizeLevelAssessment(null, 'l2');

  it('guarda la marca con su autor y su fecha, sin tocar el original', () => {
    const a = markDimension(base, 'tech', { meets: true, note: ' cubre el diseño ', by: autor, at: '2026-09-22T08:00:00Z' });
    expect(a.byDimension.tech).toEqual({ meets: true, note: 'cubre el diseño', by: autor, at: '2026-09-22T08:00:00Z' });
    expect(base.byDimension).toEqual({});
  });

  it('el head reescribe la marca del EM y queda quién fue el último', () => {
    const delEm = markDimension(base, 'tech', { meets: true, by: autor, at: '2026-09-22T08:00:00Z' });
    const delHead = markDimension(delEm, 'tech', { meets: false, note: 'aún no', by: head, at: '2026-09-23T08:00:00Z' });
    expect(delHead.byDimension.tech).toMatchObject({ meets: false, note: 'aún no', by: head });
  });

  it('sin dimensión no hay marca que guardar', () => {
    expect(markDimension(base, '', { meets: true })).toBe(base);
  });
});

describe('marksOf', () => {
  it('saca el mapa binario que espera el cálculo de progresión', () => {
    let a = normalizeLevelAssessment(null, 'l2');
    a = markDimension(a, 'tech', { meets: true, by: autor });
    a = markDimension(a, 'product', { meets: false, by: autor });
    expect(marksOf(a)).toEqual({ tech: true, product: false });
  });
});

describe('cierres', () => {
  const base = normalizeLevelAssessment(null, 'l2');
  const completion = { earned: 8, total: 10, pct: 80 };

  it('cerrar añade una entrada con los pesos, el autor y la fecha', () => {
    const a = closeAssessment(base, completion, { by: autor, at: '2026-09-22T08:00:00Z' });
    expect(a.closures).toEqual([{ at: '2026-09-22T08:00:00Z', earned: 8, total: 10, pct: 80, by: autor, sustainedMet: [] }]);
  });

  it('los cierres solo se AÑADEN: el anterior no se toca ni se reordena', () => {
    const uno = closeAssessment(base, { earned: 3, total: 10, pct: 30 }, { by: autor, at: '2026-09-01T08:00:00Z' });
    const dos = closeAssessment(uno, completion, { by: head, at: '2026-09-22T08:00:00Z' });
    expect(dos.closures.map((c) => c.pct)).toEqual([30, 80]);
    expect(uno.closures).toHaveLength(1);
  });

  it('sin cumplimiento medible no se cierra nada', () => {
    expect(closeAssessment(base, null, { by: autor })).toBe(base);
  });

  it('assertAppendOnlyClosures deja pasar lo añadido y rechaza recortar o retocar la evidencia', () => {
    const uno = { at: '2026-09-01T08:00:00Z', earned: 3, total: 10, pct: 30, by: autor };
    const dos = { at: '2026-09-22T08:00:00Z', earned: 8, total: 10, pct: 80, by: autor };
    expect(() => assertAppendOnlyClosures([uno], [uno, dos])).not.toThrow();
    expect(() => assertAppendOnlyClosures([], [uno])).not.toThrow();
    expect(() => assertAppendOnlyClosures([uno, dos], [uno])).toThrow(/no se borran/);
    expect(() => assertAppendOnlyClosures([uno], [{ ...uno, earned: 9 }])).toThrow(/no se puede modificar/);
    // Ni el porcentaje ni el autor de un cierre viejo se reescriben.
    expect(() => assertAppendOnlyClosures([uno], [{ ...uno, pct: 99 }])).toThrow(/no se puede modificar/);
    expect(() => assertAppendOnlyClosures([uno], [{ ...uno, by: head }])).toThrow(/no se puede modificar/);
    expect(() => assertAppendOnlyClosures([uno], [dos, uno])).toThrow(/no se puede modificar/);
  });

  it('closureHistory devuelve del más reciente al más antiguo, que es como lo lee la progresión', () => {
    let a = closeAssessment(base, { earned: 3, total: 10, pct: 30 }, { by: autor, at: '2026-09-01T08:00:00Z' });
    a = closeAssessment(a, completion, { by: autor, at: '2026-09-22T08:00:00Z' });
    expect(closureHistory(a).map((c) => c.pct)).toEqual([80, 30]);
    expect(lastClosure(a).pct).toBe(80);
    expect(lastClosure(base)).toBeNull();
  });
});

describe('sustainedMet en cierres y normalizeClosure (HU-0024)', () => {
  const base = normalizeLevelAssessment(null, 'l2');

  it('normalizeClosure sanea sustainedMet a array de strings y usa [] por defecto', () => {
    const sinCampo = normalizeClosure({ at: '2026-09-22T08:00:00Z', earned: 8, total: 10, pct: 80, by: autor });
    expect(sinCampo.sustainedMet).toEqual([]);

    for (const invalido of [null, undefined, 'tech', 42, {}]) {
      const c = normalizeClosure({ at: '2026-09-22T08:00:00Z', earned: 8, total: 10, pct: 80, sustainedMet: invalido });
      expect(c.sustainedMet).toEqual([]);
    }

    const sucio = normalizeClosure({
      at: '2026-09-22T08:00:00Z', earned: 8, total: 10, pct: 80,
      sustainedMet: ['tech', 123, null, '', '   ', undefined, 'tech', 'execution'],
    });
    expect(sucio.sustainedMet).toEqual(['tech', 'execution']);
  });

  it('normalizeLevelAssessment sanea sustainedMet en cierres antiguos y nuevos', () => {
    const raw = {
      levelId: 'l2',
      closures: [
        { at: '2026-09-01T10:00:00Z', earned: 5, total: 10, pct: 50 },
        { at: '2026-09-22T10:00:00Z', earned: 8, total: 10, pct: 80, sustainedMet: ['tech', null, 'execution'] },
      ],
    };
    const a = normalizeLevelAssessment(raw, 'l2');
    expect(a.closures.map((c) => c.sustainedMet)).toEqual([[], ['tech', 'execution']]);
  });

  it('closeAssessment conserva sustainedMet, y si el cierre ya trae at y by los respeta sin meta', () => {
    const conMeta = closeAssessment(
      base,
      { earned: 8, total: 10, pct: 80, sustainedMet: ['tech'] },
      { by: autor, at: '2026-09-22T08:00:00Z' },
    );
    expect(conMeta.closures).toEqual([
      { at: '2026-09-22T08:00:00Z', earned: 8, total: 10, pct: 80, by: autor, sustainedMet: ['tech'] },
    ]);

    const cierreListo = { at: '2026-10-01T08:00:00Z', earned: 10, total: 10, pct: 100, by: head, sustainedMet: ['tech', 'execution'] };
    const sinMeta = closeAssessment(conMeta, cierreListo);
    expect(sinMeta.closures.at(-1)).toEqual(cierreListo);
  });

  it('assertAppendOnlyClosures rechaza alterar sustainedMet de un cierre anterior', () => {
    const uno = { at: '2026-09-01T08:00:00Z', earned: 8, total: 10, pct: 80, by: autor, sustainedMet: ['tech'] };
    const dos = { at: '2026-09-22T08:00:00Z', earned: 10, total: 10, pct: 100, by: autor, sustainedMet: ['tech', 'execution'] };
    expect(() => assertAppendOnlyClosures([uno], [uno, dos])).not.toThrow();
    expect(() => assertAppendOnlyClosures([uno], [{ ...uno, sustainedMet: ['tech', 'execution'] }])).toThrow(/no se puede modificar/);
    expect(() => assertAppendOnlyClosures([uno], [{ ...uno, sustainedMet: [] }])).toThrow(/no se puede modificar/);
  });
});

describe('noOpportunity y setNoOpportunity (HU-0030)', () => {
  const base = normalizeLevelAssessment(null, 'l2');

  it('normalizeLevelAssessment sanea noOpportunity a mapa dimension -> { by, at }', () => {
    for (const invalido of [null, undefined, 'tech', 42, ['tech']]) {
      expect(normalizeLevelAssessment({ levelId: 'l2', noOpportunity: invalido }, 'l2').noOpportunity).toEqual({});
    }
    const sucio = normalizeLevelAssessment({
      levelId: 'l2',
      noOpportunity: {
        tech: { by: { uid: 'u-em', name: ' Eva EM ' }, at: '2026-10-01T08:00:00Z', extra: 'ignorar' },
        product: { by: { name: 'sin uid' }, at: '   ' },
        execution: {},
        rotoStr: 'sí', rotoNull: null, rotoBool: false, rotoNum: 123,
        '': { by: autor, at: '2026-10-01T08:00:00Z' },
        '   ': { by: autor, at: '2026-10-01T08:00:00Z' },
      },
    }, 'l2');
    expect(sucio.noOpportunity).toEqual({
      tech: { by: { uid: 'u-em', name: 'Eva EM' }, at: '2026-10-01T08:00:00Z' },
      product: { by: null, at: null },
      execution: { by: null, at: null },
    });
  });

  it('setNoOpportunity marca, actualiza y desmarca de forma inmutable y sanea la entrada', () => {
    const uno = setNoOpportunity(base, 'tech', true, { by: { uid: 'u-em', name: ' Eva EM ' }, at: '2026-10-01T08:00:00Z' });
    expect(uno.noOpportunity).toEqual({ tech: { by: autor, at: '2026-10-01T08:00:00Z' } });
    expect(uno).not.toBe(base);
    expect(base.noOpportunity).toEqual({});

    const dos = setNoOpportunity(uno, 'product', true, { by: autor, at: '2026-10-01T09:00:00Z' });
    const editada = setNoOpportunity(dos, 'tech', true, { by: head, at: '2026-10-02T10:00:00Z' });
    expect(editada.noOpportunity).toEqual({
      tech: { by: head, at: '2026-10-02T10:00:00Z' },
      product: { by: autor, at: '2026-10-01T09:00:00Z' },
    });
    expect(dos.noOpportunity.tech).toEqual({ by: autor, at: '2026-10-01T08:00:00Z' });

    const desmarcada = setNoOpportunity(editada, 'tech', false);
    expect('tech' in desmarcada.noOpportunity).toBe(false);
    expect(desmarcada.noOpportunity).toEqual({ product: { by: autor, at: '2026-10-01T09:00:00Z' } });
    expect(editada.noOpportunity.tech).toEqual({ by: head, at: '2026-10-02T10:00:00Z' });
    expect(setNoOpportunity(desmarcada, 'product', false, { by: head, at: '2026-10-03T08:00:00Z' }).noOpportunity).toEqual({});
  });

  it('setNoOpportunity ignora dimensiones vacías o nulas y tolera desmarcar una ausente', () => {
    expect(setNoOpportunity(base, '', true, { by: autor, at: '2026-10-01T08:00:00Z' })).toBe(base);
    expect(setNoOpportunity(base, null, true, { by: autor, at: '2026-10-01T08:00:00Z' })).toBe(base);
    expect(setNoOpportunity(base, 'tech', false).noOpportunity).toEqual({});
  });
});

describe('mergeNoOpportunity (HU-0030)', () => {
  const emAt1 = { by: autor, at: '2026-10-01T08:00:00Z' };
  const emAt2 = { by: autor, at: '2026-10-02T08:00:00Z' };
  const headAt1 = { by: head, at: '2026-10-01T09:00:00Z' };
  const headAt2 = { by: head, at: '2026-10-02T09:00:00Z' };
  const cloneEm1 = () => ({ by: { ...autor }, at: emAt1.at });

  it('aplica adiciones, cambios y borrados del llamante incluso sobre cambios del servidor', () => {
    expect(mergeNoOpportunity({ tech: headAt1 }, {}, { product: emAt1 })).toEqual({ tech: headAt1, product: emAt1 });
    expect(mergeNoOpportunity({ tech: headAt1 }, {}, { tech: emAt2 })).toEqual({ tech: emAt2 });
    expect(mergeNoOpportunity({ tech: headAt1 }, { tech: emAt1 }, { tech: emAt2 })).toEqual({ tech: emAt2 });
    const removed = mergeNoOpportunity({ tech: headAt2, product: emAt1 }, { tech: emAt1, product: emAt1 }, { product: cloneEm1() });
    expect('tech' in removed).toBe(false);
    expect(removed).toEqual({ product: emAt1 });
  });

  it('conserva cambios, adiciones y borrados del servidor en lo no tocado (por valor) sin mutar entradas', () => {
    const server = { keepSame: emAt1, serverEdit: headAt2, nullMeta: headAt1, callerDel: emAt1, callerEdit: emAt1, serverAdd: headAt1 };
    const base = { keepSame: emAt1, serverDel: emAt1, serverEdit: emAt1, nullMeta: { by: null, at: null }, callerDel: emAt1, callerEdit: emAt1 };
    const next = { keepSame: cloneEm1(), serverDel: cloneEm1(), serverEdit: cloneEm1(), nullMeta: { by: null, at: null }, callerEdit: emAt2, callerAdd: emAt2 };
    const snap = structuredClone({ server, base, next });

    const merged = mergeNoOpportunity(server, base, next);

    expect(merged).toEqual({
      keepSame: emAt1, serverEdit: headAt2, nullMeta: headAt1,
      callerEdit: emAt2, serverAdd: headAt1, callerAdd: emAt2,
    });
    expect('serverDel' in merged).toBe(false);
    expect({ server, base, next }).toEqual(snap);
  });

  it('tolera entradas null o undefined en server, base o next', () => {
    expect(mergeNoOpportunity(null, null, { tech: emAt1 })).toEqual({ tech: emAt1 });
    expect(mergeNoOpportunity({ tech: headAt1 }, undefined, undefined)).toEqual({ tech: headAt1 });
    expect(mergeNoOpportunity(undefined, { tech: emAt1 }, null)).toEqual({});
  });
});
