import { describe, it, expect } from 'vitest';
import { closureFor, levelProgressFor } from './levelProgress.js';
import { normalizeLevelAssessment, closeAssessment, closureHistory } from '../data/levelAssessment.js';

/**
 * Expectativas sostenidas y dos cierres seguidos (HU-0024):
 * - Cada cierre guarda `sustainedMet` (vía `closureFor`).
 * - `levelProgressFor` devuelve `sustainedPending`: ids de sostenidas cumplidas
 *   ahora que no aparecen en `sustainedMet` de los DOS últimos cierres.
 * - `readyToPromote` exige además `sustainedPending` vacío; `earned`, `pct` y
 *   `sub` no cambian.
 * - Un nivel sin expectativas sostenidas se comporta igual que hoy.
 */
const baseLevels = [
  { id: 'l1', code: 'L1', trackId: 'ic', order: 1 },
  { id: 'l2', code: 'L2', trackId: 'ic', order: 2 },
  { id: 'l3', code: 'L3', trackId: 'ic', order: 3 },
];

const baseDimensions = [
  { id: 'tech', name: 'Técnica', order: 1 },
  { id: 'product', name: 'Producto', order: 2 },
  { id: 'execution', name: 'Ejecución', order: 3 },
  { id: 'culture', name: 'Cultura', order: 4 },
];

const frameworkConSostenidas = {
  levels: baseLevels,
  dimensions: baseDimensions,
  expectations: [
    { levelId: 'l2', dimensionId: 'tech', text: 'Diseña un servicio', weight: 3, core: true, kind: 'sustained' },
    { levelId: 'l2', dimensionId: 'product', text: 'Discute el alcance', weight: 2, kind: 'achievement' },
    { levelId: 'l2', dimensionId: 'execution', text: 'Entrega sin arrastrar', weight: 1, kind: 'sustained' },
    { levelId: 'l2', dimensionId: 'culture', text: 'Acompaña a quien entra', weight: 4 },
    { levelId: 'l3', dimensionId: 'tech', text: 'Lidera arquitectura', weight: 3, kind: 'sustained' },
  ],
};

const frameworkSinSostenidas = {
  levels: baseLevels,
  dimensions: baseDimensions,
  expectations: [
    { levelId: 'l2', dimensionId: 'tech', text: 'Diseña un servicio', weight: 3, core: true },
    { levelId: 'l2', dimensionId: 'product', text: 'Discute el alcance', weight: 2, kind: 'achievement' },
    { levelId: 'l2', dimensionId: 'execution', text: 'Entrega sin arrastrar', weight: 1 },
    { levelId: 'l2', dimensionId: 'culture', text: 'Acompaña a quien entra', weight: 4 },
  ],
};

const persona = { levelId: 'l1' };
const autor = { uid: 'u-em', name: 'Eva EM' };
const marcas = (...ids) => Object.fromEntries(ids.map((id) => [id, true]));
const todas = marcas('tech', 'product', 'execution', 'culture');
const cierre = (pct, sustainedMet = [], extra = {}) => ({
  at: '2026-09-22T08:00:00Z',
  earned: Math.round(pct / 10),
  total: 10,
  pct,
  by: autor,
  sustainedMet,
  ...extra,
});

describe('closureFor (HU-0024)', () => {
  it('calcula earned, total, pct, at, by y sustainedMet solo con las sostenidas cumplidas del nivel', () => {
    const c = closureFor(
      frameworkConSostenidas,
      'l2',
      { tech: true, product: true, execution: false, culture: true },
      { at: '2026-09-22T08:00:00Z', by: autor },
    );
    expect(c).toEqual({
      at: '2026-09-22T08:00:00Z',
      earned: 9,
      total: 10,
      pct: 90,
      by: autor,
      sustainedMet: ['tech'],
    });
  });

  it('ignora dimensiones fuera del nivel, expectativas sin texto y sostenidas de otro nivel', () => {
    const fw = {
      ...frameworkConSostenidas,
      expectations: [
        ...frameworkConSostenidas.expectations,
        { levelId: 'l2', dimensionId: 'vacia', text: '   ', weight: 2, kind: 'sustained' },
        { levelId: 'l3', dimensionId: 'culture', text: 'Cultura L3', weight: 2, kind: 'sustained' },
      ],
    };
    const c = closureFor(
      fw,
      'l2',
      { tech: true, culture: true, vacia: true, inexistente: true },
      { at: '2026-09-22T08:00:00Z', by: autor },
    );
    expect(c.sustainedMet).toEqual(['tech']);
    expect([c.earned, c.total, c.pct]).toEqual([7, 10, 70]);
  });

  it('en un nivel sin expectativas sostenidas devuelve sustainedMet vacío', () => {
    const c = closureFor(frameworkSinSostenidas, 'l2', todas, { at: '2026-09-22T08:00:00Z', by: autor });
    expect(c).toEqual({
      at: '2026-09-22T08:00:00Z',
      earned: 10,
      total: 10,
      pct: 100,
      by: autor,
      sustainedMet: [],
    });
  });

  it('sin framework, sin nivel o sin expectativas medibles devuelve null', () => {
    expect(closureFor(frameworkConSostenidas, 'l1', {}, { at: '2026-09-22T08:00:00Z', by: autor })).toBeNull();
    expect(closureFor(null, 'l2', {}, { at: '2026-09-22T08:00:00Z', by: autor })).toBeNull();
    expect(closureFor(frameworkConSostenidas, null, {}, { at: '2026-09-22T08:00:00Z', by: autor })).toBeNull();
  });

  it('tolera meta omitida: genera fecha ISO y autor null', () => {
    const c = closureFor(frameworkConSostenidas, 'l2', marcas('tech', 'execution'));
    expect(typeof c.at).toBe('string');
    expect(c.at.length).toBeGreaterThan(0);
    expect(c.by).toBeNull();
    expect(c.sustainedMet).toEqual(['tech', 'execution']);
    expect([c.earned, c.total, c.pct]).toEqual([4, 10, 40]);
  });
});

describe('levelProgressFor · sustainedPending y readyToPromote (HU-0024)', () => {
  it('sin cierres, las sostenidas cumplidas ahora están en sustainedPending y bloquean readyToPromote aunque esté al 100 %', () => {
    const p = levelProgressFor({ person: persona, framework: frameworkConSostenidas, marks: todas, history: [] });
    expect(p.sustainedPending).toEqual(['tech', 'execution']);
    expect(p.readyToPromote).toBe(false);
    expect([p.earned, p.total, p.pct, p.sub, p.pendingSub]).toEqual([10, 10, 100, 2, 3]);
  });

  it('con un solo cierre donde se cumplieron, siguen en sustainedPending (hacen falta DOS cierres seguidos)', () => {
    const p = levelProgressFor({
      person: persona,
      framework: frameworkConSostenidas,
      marks: todas,
      history: [cierre(100, ['tech', 'execution'])],
    });
    expect(p.sustainedPending).toEqual(['tech', 'execution']);
    expect(p.readyToPromote).toBe(false);
    expect([p.earned, p.total, p.pct, p.sub, p.sustained, p.pendingSub]).toEqual([10, 10, 100, 3, true, null]);
  });

  it('con DOS cierres seguidos que las incluyen en sustainedMet, sustainedPending queda vacío y readyToPromote es true', () => {
    const p = levelProgressFor({
      person: persona,
      framework: frameworkConSostenidas,
      marks: todas,
      history: [
        cierre(100, ['tech', 'execution'], { at: '2026-10-01T08:00:00Z' }),
        cierre(60, ['tech', 'execution'], { at: '2026-09-01T08:00:00Z' }),
      ],
    });
    expect(p.sustainedPending).toEqual([]);
    expect(p.readyToPromote).toBe(true);
    expect([p.earned, p.total, p.pct, p.sub]).toEqual([10, 10, 100, 3]);
  });

  it('una racha rota en el último o en el penúltimo cierre mantiene la expectativa en sustainedPending', () => {
    const rotaUltimo = levelProgressFor({
      person: persona,
      framework: frameworkConSostenidas,
      marks: todas,
      history: [
        cierre(100, []),
        cierre(100, ['tech', 'execution']),
        cierre(100, ['tech', 'execution']),
      ],
    });
    expect(rotaUltimo.sustainedPending).toEqual(['tech', 'execution']);
    expect(rotaUltimo.readyToPromote).toBe(false);

    const rotaPenultimo = levelProgressFor({
      person: persona,
      framework: frameworkConSostenidas,
      marks: todas,
      history: [
        cierre(100, ['tech', 'execution']),
        cierre(100, []),
        cierre(100, ['tech', 'execution']),
      ],
    });
    expect(rotaPenultimo.sustainedPending).toEqual(['tech', 'execution']);
    expect(rotaPenultimo.readyToPromote).toBe(false);

    const dosRecientesSi = levelProgressFor({
      person: persona,
      framework: frameworkConSostenidas,
      marks: todas,
      history: [
        cierre(100, ['tech', 'execution']),
        cierre(100, ['tech', 'execution']),
        cierre(40, []),
      ],
    });
    expect(dosRecientesSi.sustainedPending).toEqual([]);
    expect(dosRecientesSi.readyToPromote).toBe(true);
  });

  it('con varias sostenidas, sustainedPending lista solo las que aún no cumplen los dos últimos cierres', () => {
    const p = levelProgressFor({
      person: persona,
      framework: frameworkConSostenidas,
      marks: todas,
      history: [
        cierre(100, ['tech', 'execution']),
        cierre(80, ['tech']),
      ],
    });
    expect(p.sustainedPending).toEqual(['execution']);
    expect(p.readyToPromote).toBe(false);
  });

  it('una sostenida NO cumplida ahora va en missing y NO en sustainedPending; los logros nunca van en sustainedPending', () => {
    const p = levelProgressFor({
      person: persona,
      framework: frameworkConSostenidas,
      marks: marcas('product', 'culture'),
      history: [],
    });
    expect(p.sustainedPending).toEqual([]);
    expect(p.missing.map((m) => m.id)).toEqual(['tech', 'execution']);
    expect(p.readyToPromote).toBe(false);
  });

  it('cierres antiguos sin campo sustainedMet se tratan como [] sin fallar', () => {
    const p = levelProgressFor({
      person: persona,
      framework: frameworkConSostenidas,
      marks: todas,
      history: [{ pct: 100 }, { pct: 100 }],
    });
    expect(p.sustainedPending).toEqual(['tech', 'execution']);
    expect(p.readyToPromote).toBe(false);
    expect(p.sub).toBe(3);
  });

  it('earned, pct y sub no cambian respecto a un nivel equivalente sin sostenidas', () => {
    const casos = [
      { marks: marcas('tech', 'product'), history: [] },
      { marks: marcas('tech', 'execution', 'culture'), history: [] },
      { marks: marcas('tech', 'execution', 'culture'), history: [cierre(80, ['tech'])] },
      { marks: todas, history: [] },
      { marks: todas, history: [cierre(100, ['tech'])] },
    ];
    for (const { marks, history } of casos) {
      const con = levelProgressFor({ person: persona, framework: frameworkConSostenidas, marks, history });
      const sin = levelProgressFor({ person: persona, framework: frameworkSinSostenidas, marks, history });
      expect([con.earned, con.total, con.pct, con.sub, con.sustained, con.pendingSub])
        .toEqual([sin.earned, sin.total, sin.pct, sin.sub, sin.sustained, sin.pendingSub]);
    }
  });

  it('aunque sustainedPending esté vacío, si faltan otras expectativas readyToPromote sigue siendo false', () => {
    const p = levelProgressFor({
      person: persona,
      framework: frameworkConSostenidas,
      marks: marcas('tech', 'execution', 'culture'),
      history: [cierre(80, ['tech', 'execution']), cierre(80, ['tech', 'execution'])],
    });
    expect(p.sustainedPending).toEqual([]);
    expect(p.readyToPromote).toBe(false);
  });

  it('un nivel sin expectativas sostenidas se comporta exactamente igual que hoy (100 % propone subir ya)', () => {
    const p = levelProgressFor({ person: persona, framework: frameworkSinSostenidas, marks: todas, history: [] });
    expect(p.sustainedPending).toEqual([]);
    expect(p.readyToPromote).toBe(true);
    expect([p.earned, p.total, p.pct, p.sub, p.pendingSub]).toEqual([10, 10, 100, 2, 3]);
  });

  it('flujo completo con closeAssessment + closureFor + closureHistory exige dos cierres seguidos', () => {
    let assessment = normalizeLevelAssessment(null, 'l2');

    const antes = levelProgressFor({
      person: persona, framework: frameworkConSostenidas, marks: todas, history: closureHistory(assessment),
    });
    expect([antes.sustainedPending, antes.readyToPromote, antes.sub]).toEqual([['tech', 'execution'], false, 2]);

    assessment = closeAssessment(
      assessment,
      closureFor(frameworkConSostenidas, 'l2', todas, { at: '2026-09-01T08:00:00Z', by: autor }),
    );
    const trasUno = levelProgressFor({
      person: persona, framework: frameworkConSostenidas, marks: todas, history: closureHistory(assessment),
    });
    expect([trasUno.sustainedPending, trasUno.readyToPromote, trasUno.sub]).toEqual([['tech', 'execution'], false, 3]);

    assessment = closeAssessment(
      assessment,
      closureFor(frameworkConSostenidas, 'l2', todas, { at: '2026-10-01T08:00:00Z', by: autor }),
    );
    const trasDos = levelProgressFor({
      person: persona, framework: frameworkConSostenidas, marks: todas, history: closureHistory(assessment),
    });
    expect([trasDos.sustainedPending, trasDos.readyToPromote, trasDos.sub]).toEqual([[], true, 3]);
  });
});
