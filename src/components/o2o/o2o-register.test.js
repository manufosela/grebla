/**
 * <o2o-register> · franja de carrera en el registro de O2O (HU-0034).
 *
 * Verifica montando el componente por `render()`:
 * 1. En la lista `Falta:`, las expectativas con `noOpportunity: true` llevan
 *    `(sin oportunidad por ahora)` tras el nombre (sin romper `(imprescindible)`
 *    ni el orden por peso / límite de 3).
 * 2. Si `progress.sustainedPending` no está vacío y `readyToPromote` es falso,
 *    se añade «Las sostenidas tienen que mantenerse en otra valoración cerrada»
 *    (también cuando convive con el aviso de `pendingSub === 3`, y nunca cuando
 *    `readyToPromote` es verdadero o `sustainedPending` está vacío).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { levelProgressFor } from '../../tools/career/domain/levelProgress.js';

const sessionsUsecase = vi.hoisted(() => ({
  listSessions: vi.fn(),
  createSession: vi.fn(),
  updateSession: vi.fn(),
  removeSession: vi.fn(),
}));
vi.mock('../../tools/o2o/application/usecases/sessions.js', () => sessionsUsecase);

const firestoreLib = vi.hoisted(() => ({ getPersonProfile: vi.fn() }));
vi.mock('../../lib/firestore.js', () => firestoreLib);

const frameworkLib = vi.hoisted(() => ({ getFramework: vi.fn() }));
vi.mock('../../lib/careerFramework.js', () => frameworkLib);

const assessmentLib = vi.hoisted(() => ({ getPersonLevelProgress: vi.fn() }));
vi.mock('../../lib/careerAssessment.js', () => assessmentLib);

const { O2ORegister } = await import('./o2o-register.js');

// ── Helpers para inspeccionar TemplateResult de Lit desde render() ───────────

const VOID_TAGS = new Set([
  'input', 'br', 'hr', 'img', 'meta', 'link', 'area', 'base', 'col', 'embed', 'param', 'source', 'track', 'wbr',
]);
const TAG_RE = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9-]+)\s*>|<([a-zA-Z0-9-]+)((?:\s+(?:"[^"]*"|'[^']*'|[^"'<>])*?)?)(\/?)\s*>|([^<]+)/gu;
const ATTR_RE = /([.?@]?[a-zA-Z0-9_-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gu;
const EXACT_SLOT_RE = /^__SLOT_(\d+)__$/u;
const INLINE_SLOT_RE = /__SLOT_(\d+)__/gu;
const SUSTAINED_NOTICE_RE = /Las sostenidas tienen que mantenerse en otra valoraci[oó]n cerrada/u;

function flattenLit(node, slots = []) {
  if (node == null || node === false || typeof node === 'symbol') return { markup: '', slots };
  if (Array.isArray(node)) {
    let markup = '';
    for (const item of node) markup += flattenLit(item, slots).markup;
    return { markup, slots };
  }
  if (typeof node === 'object' && Array.isArray(node.strings) && Array.isArray(node.values)) {
    let markup = '';
    for (let i = 0; i < node.strings.length; i += 1) {
      markup += node.strings[i];
      if (i < node.values.length) {
        const val = node.values[i];
        const inOpenTag = markup.lastIndexOf('<') > markup.lastIndexOf('>');
        const inAttr = inOpenTag && /=\s*["']?$/u.test(markup);
        if (inAttr) {
          const idx = slots.length;
          slots.push(val);
          markup += `__SLOT_${idx}__`;
        } else {
          markup += flattenLit(val, slots).markup;
        }
      }
    }
    return { markup, slots };
  }
  return { markup: String(node), slots };
}

function resolveSlotValue(raw, slots) {
  const exact = EXACT_SLOT_RE.exec(raw);
  if (exact) return slots[Number(exact[1])];
  return raw.replaceAll(INLINE_SLOT_RE, (_, i) => String(slots[Number(i)] ?? ''));
}

function parseAttrs(attrStr, slots) {
  const attrs = {};
  if (!attrStr) return attrs;
  for (const match of attrStr.matchAll(ATTR_RE)) {
    const [, name, dq, sq, uq] = match;
    const raw = dq ?? sq ?? uq;
    attrs[name] = raw === undefined ? true : resolveSlotValue(raw, slots);
  }
  return attrs;
}

function parseLit(tpl) {
  const { markup, slots } = flattenLit(tpl);
  const root = { tag: '#root', attrs: {}, children: [] };
  const stack = [root];
  for (const match of markup.matchAll(TAG_RE)) {
    const [, closeTag, openTag, attrStr, selfClose, text] = match;
    if (closeTag) {
      const target = closeTag.toLowerCase();
      while (stack.length > 1 && stack.at(-1).tag !== target) stack.pop();
      if (stack.length > 1) stack.pop();
    } else if (openTag) {
      const tag = openTag.toLowerCase();
      const el = { tag, attrs: parseAttrs(attrStr, slots), children: [] };
      stack.at(-1).children.push(el);
      if (!selfClose && !VOID_TAGS.has(tag)) stack.push(el);
    } else if (text) {
      stack.at(-1).children.push({ text });
    }
  }
  return root;
}

function walk(node, pred, out = []) {
  for (const child of node.children ?? []) {
    if (child.tag) {
      if (pred(child)) out.push(child);
      walk(child, pred, out);
    }
  }
  return out;
}

function textContent(node) {
  if (!node) return '';
  if (typeof node.text === 'string') return node.text;
  return (node.children ?? []).map(textContent).join('').replaceAll(/\s+/gu, ' ').trim();
}

function extractCareerBand(tpl) {
  const tree = parseLit(tpl);
  const careerBand = walk(tree, (n) => n.tag === 'p' && String(n.attrs.class ?? '').includes('rm-context'))
    .find((n) => textContent(n).includes('Carrera:')) ?? null;
  return {
    tree,
    careerBand,
    careerText: careerBand ? textContent(careerBand) : null,
  };
}

// ── Fixtures ──────────────────────────────────────────────────────────────────

const PERSON = { id: 'dev', name: 'Ana Dev', levelId: 'l1' };

const FRAMEWORK = {
  levels: [
    { id: 'l1', code: 'L1', title: 'Mid', trackId: 'ic', order: 1 },
    { id: 'l2', code: 'L2', title: 'Senior', trackId: 'ic', order: 2 },
  ],
  dimensions: [
    { id: 'tech', name: 'Técnica', order: 1 },
    { id: 'lead', name: 'Liderazgo', order: 2 },
    { id: 'mentor', name: 'Mentoría', order: 3 },
    { id: 'arch', name: 'Arquitectura', order: 4 },
  ],
  expectations: [
    { levelId: 'l2', dimensionId: 'tech', text: 'Mantiene calidad', weight: 3, kind: 'sustained' },
    { levelId: 'l2', dimensionId: 'lead', text: 'Lidera un proyecto', weight: 3, needsOpportunity: true },
    { levelId: 'l2', dimensionId: 'mentor', text: 'Mentoriza a un junior', weight: 2, needsOpportunity: true },
    { levelId: 'l2', dimensionId: 'arch', text: 'Define arquitectura', weight: 2, core: true },
  ],
};

function makeProgress(overrides = {}) {
  return {
    levelId: 'l1',
    levelCode: 'L1',
    nextLevelId: 'l2',
    nextLevelCode: 'L2',
    sub: 2,
    label: 'L1-2',
    pct: 50,
    earned: 5,
    total: 10,
    missing: [],
    coreMissing: [],
    noOpportunityMissing: [],
    sustained: false,
    pendingSub: null,
    sustainedPending: [],
    readyToPromote: false,
    ...overrides,
  };
}

function renderRegister(progress, { person = PERSON, people = [person], personId = person.id } = {}) {
  const el = new O2ORegister();
  el.people = people;
  el._personId = personId;
  el._progress = progress;
  return { el, ...extractCareerBand(el.render()) };
}

describe('<o2o-register> · franja de carrera en render() (HU-0034)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    sessionsUsecase.listSessions.mockResolvedValue([]);
    firestoreLib.getPersonProfile.mockResolvedValue(null);
    frameworkLib.getFramework.mockResolvedValue(FRAMEWORK);
    assessmentLib.getPersonLevelProgress.mockResolvedValue(null);
  });

  it('sin _progress, render() no pinta la franja de carrera', () => {
    const { el, careerBand } = renderRegister(null);

    expect(el).toBeInstanceOf(O2ORegister);
    expect(careerBand).toBeNull();
  });

  it('en la lista Falta añade (sin oportunidad por ahora) tras el nombre solo en expectativas con noOpportunity true', () => {
    const progress = makeProgress({
      pct: 40,
      earned: 4,
      total: 10,
      missing: [
        { id: 'mentor', name: 'Mentoría', text: 'Mentoriza', weight: 1, core: false, needsOpportunity: true, noOpportunity: false },
        { id: 'lead', name: 'Liderazgo', text: 'Lidera', weight: 3, core: false, needsOpportunity: true, noOpportunity: true },
        { id: 'tech', name: 'Técnica', text: 'Diseña', weight: 2, core: true, needsOpportunity: false, noOpportunity: false },
      ],
      coreMissing: ['tech'],
      noOpportunityMissing: ['lead'],
    });

    const { careerText } = renderRegister(progress);

    expect(careerText).toContain('Falta: Liderazgo (sin oportunidad por ahora), Técnica (imprescindible), Mentoría.');
    expect(careerText).not.toContain('Técnica (imprescindible) (sin oportunidad por ahora)');
    expect(careerText).not.toContain('Mentoría (sin oportunidad por ahora)');
  });

  it('si una expectativa faltante es a la vez core y noOpportunity true, conserva ambas marcas tras el nombre', () => {
    const progress = makeProgress({
      pct: 70,
      earned: 7,
      total: 10,
      missing: [
        { id: 'arch', name: 'Arquitectura', text: 'Define arquitectura', weight: 3, core: true, needsOpportunity: true, noOpportunity: true },
      ],
      coreMissing: ['arch'],
      noOpportunityMissing: ['arch'],
    });

    const { careerText } = renderRegister(progress);

    expect(careerText).toContain('Falta:');
    expect(careerText).toMatch(/Falta:\s*Arquitectura\b.*imprescindible/u);
    expect(careerText).toMatch(/Falta:\s*Arquitectura\b.*sin oportunidad por ahora/u);
  });

  it('mantiene el límite de 3 expectativas en Falta ordenadas por peso, marcando las que tienen noOpportunity true', () => {
    const progress = makeProgress({
      pct: 20,
      earned: 2,
      total: 12,
      missing: [
        { id: 'fourth', name: 'MARKER_FOURTH_DIM_HU34', text: 'Cuarta', weight: 1, core: false, needsOpportunity: true, noOpportunity: true },
        { id: 'mentor', name: 'Mentoría', text: 'Mentoriza', weight: 2, core: false, needsOpportunity: true, noOpportunity: true },
        { id: 'tech', name: 'Técnica', text: 'Diseña', weight: 3, core: false, needsOpportunity: false, noOpportunity: false },
        { id: 'lead', name: 'Liderazgo', text: 'Lidera', weight: 4, core: false, needsOpportunity: true, noOpportunity: true },
      ],
      noOpportunityMissing: ['lead', 'mentor', 'fourth'],
    });

    const { careerText } = renderRegister(progress);

    expect(careerText).toContain('Falta: Liderazgo (sin oportunidad por ahora), Técnica, Mentoría (sin oportunidad por ahora).');
    expect(careerText).not.toContain('MARKER_FOURTH_DIM_HU34');
  });

  it('si progress.sustainedPending no está vacío y readyToPromote es false, añade el aviso de sostenidas pendientes', () => {
    const progress = makeProgress({
      sub: 3,
      label: 'L1-3',
      pct: 100,
      earned: 10,
      total: 10,
      missing: [],
      pendingSub: null,
      sustainedPending: ['tech'],
      readyToPromote: false,
    });

    const { careerText } = renderRegister(progress);

    expect(careerText).toMatch(SUSTAINED_NOTICE_RE);
    expect(careerText).not.toMatch(/toca plantear la subida/i);
    expect(careerText).not.toContain('Falta:');
  });

  it('si progress.sustainedPending no está vacío y pendingSub es 3 (sin readyToPromote), mantiene el aviso del -3 y añade el de sostenidas', () => {
    const progress = makeProgress({
      sub: 2,
      label: 'L1-2',
      pct: 100,
      earned: 10,
      total: 10,
      missing: [],
      pendingSub: 3,
      sustainedPending: ['tech'],
      readyToPromote: false,
    });

    const { careerText } = renderRegister(progress);

    expect(careerText).toMatch(/Para el L1-3 hace falta mantener el 80 % en otra valoraci[oó]n/u);
    expect(careerText).toMatch(SUSTAINED_NOTICE_RE);
    expect(careerText).not.toMatch(/toca plantear la subida/i);
  });

  it('si progress.readyToPromote es true, muestra el aviso de subida y nunca añade el de sostenidas pendientes', () => {
    const cleanReady = renderRegister(makeProgress({
      sub: 3,
      label: 'L1-3',
      pct: 100,
      earned: 10,
      total: 10,
      sustainedPending: [],
      readyToPromote: true,
    }));
    const readyWithPending = renderRegister(makeProgress({
      sub: 3,
      label: 'L1-3',
      pct: 100,
      earned: 10,
      total: 10,
      sustainedPending: ['tech'],
      readyToPromote: true,
    }));

    expect(cleanReady.careerText).toContain('Cumple el 100 %: toca plantear la subida de nivel.');
    expect(cleanReady.careerText).not.toMatch(SUSTAINED_NOTICE_RE);
    expect(readyWithPending.careerText).toContain('Cumple el 100 %: toca plantear la subida de nivel.');
    expect(readyWithPending.careerText).not.toMatch(SUSTAINED_NOTICE_RE);
  });

  it('si progress.sustainedPending está vacío o ausente y readyToPromote es false, no añade el aviso de sostenidas pendientes', () => {
    const emptyPending = renderRegister(makeProgress({ sustainedPending: [], readyToPromote: false }));
    const missingField = renderRegister(makeProgress({ sustainedPending: undefined, readyToPromote: false }));

    expect(emptyPending.careerText).not.toMatch(SUSTAINED_NOTICE_RE);
    expect(missingField.careerText).not.toMatch(SUSTAINED_NOTICE_RE);
  });

  it('al seleccionar una persona con progreso real de levelProgressFor, render() muestra sin oportunidad y sostenidas pendientes a la vez', async () => {
    const realProgress = levelProgressFor({
      person: PERSON,
      framework: FRAMEWORK,
      marks: { tech: true, arch: true },
      history: [],
      noOpportunity: { lead: true },
    });
    assessmentLib.getPersonLevelProgress.mockResolvedValue(realProgress);

    const el = new O2ORegister();
    el.people = [PERSON];
    el.persistence = {};
    await el._selectPerson(PERSON.id);
    const { careerText } = extractCareerBand(el.render());

    expect(careerText).toContain('L1-2 · 50 % hacia L2 (5 de 10 puntos aceptados).');
    expect(careerText).toContain('Falta: Liderazgo (sin oportunidad por ahora), Mentoría.');
    expect(careerText).toMatch(SUSTAINED_NOTICE_RE);
    expect(careerText).not.toMatch(/toca plantear la subida/i);
  });
});
