/**
 * <career-person-panel> · aviso de expectativas sostenidas pendientes en
 * Seguimiento (HU-0033).
 *
 * Monta el componente mediante su ciclo público (`updated` + `render()`), sin
 * invocar métodos privados de pintado ni asignar estado interno directamente.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const auth = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock('../../lib/auth.js', () => auth);

const claimsLib = vi.hoisted(() => ({
  listClaims: vi.fn(),
  submitClaim: vi.fn(),
  reviewClaim: vi.fn(),
  markAsReviewer: vi.fn(),
}));
vi.mock('../../lib/careerClaims.js', () => claimsLib);

const assessLib = vi.hoisted(() => ({
  getLevelAssessment: vi.fn(),
  saveLevelAssessment: vi.fn(),
}));
vi.mock('../../lib/careerAssessment.js', () => assessLib);

const evidenceLib = vi.hoisted(() => ({
  listEvidence: vi.fn(),
  addEvidence: vi.fn(),
}));
vi.mock('../../lib/careerEvidence.js', () => evidenceLib);

const objectivesLib = vi.hoisted(() => ({
  listObjectives: vi.fn(),
  addObjective: vi.fn(),
  closeObjectiveFor: vi.fn(),
  updateObjectiveFor: vi.fn(),
}));
vi.mock('../../lib/careerObjectives.js', () => objectivesLib);

const { CareerPersonPanel } = await import('./career-person-panel.js');

const SUSTAINED_NOTE = 'Las expectativas sostenidas cuentan cuando se mantienen en dos valoraciones cerradas seguidas';

// ── Helpers para inspeccionar TemplateResult de Lit sin montar DOM ────────────

const VOID_TAGS = new Set(['input', 'br', 'hr', 'img', 'meta', 'link', 'area', 'base', 'col', 'embed', 'param', 'source', 'track', 'wbr']);
const BLOCK_TAGS = new Set(['p', 'div', 'li', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'section', 'article', 'aside', 'header', 'footer', 'details', 'summary', 'br']);
const TAG_RE = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9-]+)\s*>|<([a-zA-Z0-9-]+)((?:\s+(?:"[^"]*"|'[^']*'|[^"'<>])*?)?)(\/?)\s*>|([^<]+)/gu;
const ATTR_RE = /([.?@]?[a-zA-Z0-9_-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gu;
const EXACT_SLOT_RE = /^__SLOT_(\d+)__$/u;
const INLINE_SLOT_RE = /__SLOT_(\d+)__/gu;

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
  const root = { tag: '#root', attrs: {}, children: [], parent: null };
  const stack = [root];
  for (const match of markup.matchAll(TAG_RE)) {
    const [, closeTag, openTag, attrStr, selfClose, text] = match;
    if (closeTag) {
      const target = closeTag.toLowerCase();
      while (stack.length > 1 && stack.at(-1).tag !== target) stack.pop();
      if (stack.length > 1) stack.pop();
    } else if (openTag) {
      const tag = openTag.toLowerCase();
      const parent = stack.at(-1);
      const el = { tag, attrs: parseAttrs(attrStr, slots), children: [], parent };
      parent.children.push(el);
      if (!selfClose && !VOID_TAGS.has(tag)) stack.push(el);
    } else if (text) {
      stack.at(-1).children.push({ text, parent: stack.at(-1) });
    }
  }
  return root;
}

function rawText(node) {
  if (!node) return '';
  if (typeof node.text === 'string') return node.text;
  const inner = (node.children ?? []).map(rawText).join('');
  return BLOCK_TAGS.has(node.tag) ? ` ${inner} ` : inner;
}

function textContent(node) {
  return rawText(node).replaceAll(/\s+/gu, ' ').trim();
}

// ── Fixtures ──────────────────────────────────────────────────────────────────

const FRAMEWORK = {
  levels: [
    { id: 'l1', code: 'L1', title: 'Engineer', trackId: 'ic', order: 1 },
    { id: 'l2', code: 'L2', title: 'Senior Engineer', trackId: 'ic', order: 2 },
  ],
  dimensions: [
    { id: 'dim_tech', name: 'Excelencia técnica', order: 1 },
    { id: 'dim_lead', name: 'Liderazgo de equipo', order: 2 },
    { id: 'dim_prod', name: 'Visión de producto', order: 3 },
    { id: 'dim_exec', name: 'Entrega y ejecución', order: 4 },
  ],
  expectations: [
    { levelId: 'l2', dimensionId: 'dim_tech', text: 'Mantiene el criterio técnico', weight: 3, kind: 'sustained' },
    { levelId: 'l2', dimensionId: 'dim_lead', text: 'Acompaña de forma continua al equipo', weight: 3, kind: 'sustained' },
    { levelId: 'l2', dimensionId: 'dim_prod', text: 'Lanza una iniciativa de negocio', weight: 2, kind: 'achievement' },
    { levelId: 'l2', dimensionId: 'dim_exec', text: 'Sostiene la cadencia de entregas', weight: 2, kind: 'sustained' },
  ],
};

const PERSON = {
  id: 'dev',
  uid: 'u-dev',
  levelId: 'l1',
  careerReviewers: { firstUid: 'u-em', secondUid: 'u-head' },
};

const acceptedClaim = (dimensionId) => ({
  levelId: 'l2',
  dimensionId,
  status: 'claimed',
  reviews: {
    first: { decision: 'accept' },
    second: { decision: 'accept' },
  },
});

const closure = (at, sustainedMet, { earned = 6, total = 10 } = {}) => ({
  at,
  earned,
  total,
  pct: Math.round((earned * 100) / total),
  by: { uid: 'u-em', name: 'Eva Manager' },
  sustainedMet,
});

const assessmentWith = (closures = []) => ({
  levelId: 'l2',
  byDimension: {},
  closures,
  noOpportunity: {},
});

async function renderSeguimiento({ claims = [], assessment = assessmentWith(), person = PERSON, framework = FRAMEWORK } = {}) {
  claimsLib.listClaims.mockResolvedValue(claims);
  assessLib.getLevelAssessment.mockResolvedValue(assessment);
  evidenceLib.listEvidence.mockResolvedValue([]);
  objectivesLib.listObjectives.mockResolvedValue([]);

  const panel = new CareerPersonPanel();
  panel.section = 'seguimiento';
  panel.person = person;
  panel.framework = framework;
  panel.updated(new Map([['person', undefined], ['framework', undefined]]));
  await new Promise((resolve) => setImmediate(resolve));
  return textContent(parseLit(panel.render()));
}

describe('<career-person-panel> · aviso de expectativas sostenidas pendientes en Seguimiento (HU-0033)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    auth.getCurrentUser.mockReturnValue({ uid: 'u-dev', displayName: 'Dev' });
  });

  it('muestra la nota con el nombre de la expectativa sostenida pendiente cuando aún no hay cierres', async () => {
    const text = await renderSeguimiento({
      claims: [acceptedClaim('dim_tech'), acceptedClaim('dim_prod')],
      assessment: assessmentWith([]),
    });

    expect(text).toContain(SUSTAINED_NOTE);
    expect(text).toContain('Excelencia técnica');
    expect(text).not.toContain('dim_tech');
    expect(text).not.toContain('Visión de producto');
    expect(text).not.toContain('Entrega y ejecución');
  });

  it('muestra los nombres de todas las expectativas sostenidas pendientes cuando solo hay un cierre', async () => {
    const text = await renderSeguimiento({
      claims: [acceptedClaim('dim_tech'), acceptedClaim('dim_lead'), acceptedClaim('dim_prod')],
      assessment: assessmentWith([
        closure('2026-09-01T09:00:00Z', ['dim_tech', 'dim_lead'], { earned: 8, total: 10 }),
      ]),
    });

    expect(text).toContain(SUSTAINED_NOTE);
    expect(text).toContain('Excelencia técnica');
    expect(text).toContain('Liderazgo de equipo');
    expect(text).not.toContain('dim_tech');
    expect(text).not.toContain('dim_lead');
    expect(text).not.toContain('Visión de producto');
  });

  it('nombra solo las sostenidas que aún no constan en los dos últimos cierres y omite las ya consolidadas', async () => {
    const text = await renderSeguimiento({
      claims: [acceptedClaim('dim_tech'), acceptedClaim('dim_lead')],
      assessment: assessmentWith([
        closure('2026-08-01T09:00:00Z', ['dim_tech'], { earned: 3, total: 10 }),
        closure('2026-09-01T09:00:00Z', ['dim_tech', 'dim_lead'], { earned: 6, total: 10 }),
      ]),
    });

    expect(text).toContain(SUSTAINED_NOTE);
    expect(text).toContain('Liderazgo de equipo');
    expect(text).not.toContain('Excelencia técnica');
  });

  it('sigue mostrando la sostenida pendiente si la racha se rompió en el penúltimo cierre', async () => {
    const text = await renderSeguimiento({
      claims: [acceptedClaim('dim_tech')],
      assessment: assessmentWith([
        closure('2026-07-01T09:00:00Z', ['dim_tech'], { earned: 3, total: 10 }),
        closure('2026-08-01T09:00:00Z', [], { earned: 0, total: 10 }),
        closure('2026-09-01T09:00:00Z', ['dim_tech'], { earned: 3, total: 10 }),
      ]),
    });

    expect(text).toContain(SUSTAINED_NOTE);
    expect(text).toContain('Excelencia técnica');
  });

  it('también muestra la nota cuando todavía no existe documento de valoración guardado (assessment null)', async () => {
    const text = await renderSeguimiento({
      claims: [acceptedClaim('dim_tech')],
      assessment: null,
    });

    expect(text).toContain(SUSTAINED_NOTE);
    expect(text).toContain('Excelencia técnica');
  });

  it('no muestra la nota cuando todas las expectativas sostenidas aceptadas ya constan en los dos últimos cierres', async () => {
    const text = await renderSeguimiento({
      claims: [acceptedClaim('dim_tech'), acceptedClaim('dim_lead'), acceptedClaim('dim_prod'), acceptedClaim('dim_exec')],
      assessment: assessmentWith([
        closure('2026-08-01T09:00:00Z', ['dim_tech', 'dim_lead', 'dim_exec'], { earned: 10, total: 10 }),
        closure('2026-09-01T09:00:00Z', ['dim_tech', 'dim_lead', 'dim_exec'], { earned: 10, total: 10 }),
      ]),
    });

    expect(text).toContain('100 % de L2');
    expect(text).not.toContain(SUSTAINED_NOTE);
  });

  it('no muestra la nota cuando solo hay expectativas de logro aceptadas y ninguna sostenida pendiente', async () => {
    const text = await renderSeguimiento({
      claims: [acceptedClaim('dim_prod')],
      assessment: assessmentWith([]),
    });

    expect(text).toContain('20 % de L2');
    expect(text).not.toContain(SUSTAINED_NOTE);
  });
});
