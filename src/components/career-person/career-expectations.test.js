/**
 * <career-expectations> · tipo de expectativa (sostenida), dependencia de
 * oportunidad y texto explicativo de la pirámide (HU-0033).
 *
 * Monta el componente mediante su `render()` público, sin invocar métodos
 * privados de pintado.
 */
import { describe, it, expect } from 'vitest';
import { CareerExpectations } from './career-expectations.js';

const PYRAMID_TEXT = 'Los niveles altos piden un hueco (alguien a quien mentorizar, un equipo que liderar). '
  + 'Ese hueco aparece cuando el equipo crece o alguien sale o asciende; mientras no lo hay, la expectativa sigue contando como no cumplida.';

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

function walk(node, pred, out = []) {
  for (const child of node?.children ?? []) {
    if (child.tag) {
      if (pred(child)) out.push(child);
      walk(child, pred, out);
    }
  }
  return out;
}

function hasClass(node, cls) {
  const raw = node?.attrs?.class;
  return typeof raw === 'string' && raw.split(/\s+/u).includes(cls);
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

function renderExpectations({ framework, person = PERSON, claims = [], viewerUid = 'u-dev', levelId } = {}) {
  const el = new CareerExpectations();
  el.person = person;
  el.framework = framework;
  el.claims = claims;
  el.viewerUid = viewerUid;
  if (levelId !== undefined) el.levelId = levelId;
  return parseLit(el.render());
}

function expectationRowMap(tree) {
  const list = walk(tree, (n) => n.tag === 'ul')[0];
  const items = (list?.children ?? []).filter((n) => n.tag === 'li');
  return items.map((li) => {
    const head = walk(li, (n) => hasClass(n, 'head'))[0] ?? li;
    const metas = walk(head, (n) => hasClass(n, 'meta'));
    const dim = walk(head, (n) => hasClass(n, 'dim'))[0] ?? head;
    return {
      li,
      headText: textContent(head),
      dimText: textContent(dim),
      metaText: metas.map(textContent).join(' ').replaceAll(/\s+/gu, ' ').trim(),
    };
  });
}

// ── Fixtures ──────────────────────────────────────────────────────────────────

const LEVELS = [
  { id: 'l1', code: 'L1', title: 'Engineer', trackId: 'ic', order: 1 },
  { id: 'l2', code: 'L2', title: 'Senior Engineer', trackId: 'ic', order: 2 },
  { id: 'l3', code: 'L3', title: 'Staff Engineer', trackId: 'ic', order: 3 },
];

const DIMENSIONS = [
  { id: 'tech', name: 'Excelencia técnica', order: 1 },
  { id: 'product', name: 'Visión de producto', order: 2 },
  { id: 'execution', name: 'Entrega y ejecución', order: 3 },
  { id: 'culture', name: 'Contribución cultural', order: 4 },
  { id: 'mentor', name: 'Mentoría', order: 5 },
  { id: 'lead', name: 'Liderazgo de equipo', order: 6 },
];

const PERSON = {
  id: 'dev',
  uid: 'u-dev',
  levelId: 'l1',
  careerReviewers: { firstUid: 'u-em', secondUid: 'u-head' },
};

describe('<career-expectations> · tipo, oportunidad y texto de la pirámide (HU-0033)', () => {
  it('muestra sostenida en la meta solo cuando expectationKind(celda) es sustained y nunca anota logro', () => {
    const framework = {
      levels: LEVELS,
      dimensions: DIMENSIONS.slice(0, 4),
      expectations: [
        { levelId: 'l2', dimensionId: 'tech', text: 'Mantiene calidad en producción', weight: 3, core: true, kind: 'sustained' },
        { levelId: 'l2', dimensionId: 'product', text: 'Lanza una iniciativa de negocio', weight: 2, kind: 'achievement' },
        { levelId: 'l2', dimensionId: 'execution', text: 'Entrega proyectos complejos', weight: 1 },
        { levelId: 'l2', dimensionId: 'culture', text: 'Cuida el listón del equipo', weight: 2, kind: 'MARKER_KIND_HU33' },
      ],
    };

    const tree = renderExpectations({ framework });
    const rows = expectationRowMap(tree);
    const byDim = (name) => rows.find((r) => r.dimText.includes(name));

    const tech = byDim('Excelencia técnica');
    const product = byDim('Visión de producto');
    const execution = byDim('Entrega y ejecución');
    const culture = byDim('Contribución cultural');

    expect(rows).toHaveLength(4);
    expect(tech?.metaText).toMatch(/peso 3/i);
    expect(tech?.metaText).toMatch(/imprescindible/i);
    expect(tech?.metaText).toMatch(/\bsostenida\b/i);
    expect(tech?.metaText).not.toMatch(/\blogro\b/i);
    expect(tech?.metaText).not.toMatch(/depende de oportunidad/i);

    expect(product?.metaText).toMatch(/peso 2/i);
    expect(product?.metaText).not.toMatch(/\bsostenida\b/i);
    expect(product?.metaText).not.toMatch(/\blogro\b/i);

    expect(execution?.metaText).toMatch(/peso 1/i);
    expect(execution?.metaText).not.toMatch(/\bsostenida\b/i);
    expect(execution?.metaText).not.toMatch(/\blogro\b/i);

    expect(culture?.metaText).toMatch(/peso 2/i);
    expect(culture?.metaText).not.toMatch(/\bsostenida\b/i);
    expect(culture?.metaText).not.toMatch(/\blogro\b/i);
  });

  it('muestra depende de oportunidad en la meta cuando needsOpportunity(celda) es true y la combina con peso, imprescindible y sostenida', () => {
    const framework = {
      levels: LEVELS,
      dimensions: DIMENSIONS,
      expectations: [
        { levelId: 'l2', dimensionId: 'mentor', text: 'Mentoriza a una persona del equipo', weight: 2, needsOpportunity: true },
        { levelId: 'l2', dimensionId: 'lead', text: 'Lidera un equipo técnico', weight: 3, core: true, kind: 'sustained', needsOpportunity: true },
        { levelId: 'l2', dimensionId: 'tech', text: 'Diseña sistemas críticos', weight: 2, needsOpportunity: false },
        { levelId: 'l2', dimensionId: 'culture', text: 'Aporta feedback constructivo', weight: 1, needsOpportunity: 'true' },
      ],
    };

    const tree = renderExpectations({ framework });
    const rows = expectationRowMap(tree);
    const byDim = (name) => rows.find((r) => r.dimText.includes(name));

    const mentor = byDim('Mentoría');
    const lead = byDim('Liderazgo de equipo');
    const tech = byDim('Excelencia técnica');
    const culture = byDim('Contribución cultural');

    expect(rows).toHaveLength(4);
    expect(mentor?.metaText).toMatch(/peso 2/i);
    expect(mentor?.metaText).toMatch(/depende de oportunidad/i);
    expect(mentor?.metaText).not.toMatch(/\bsostenida\b/i);
    expect(mentor?.metaText).not.toMatch(/\blogro\b/i);

    expect(lead?.metaText).toMatch(/peso 3/i);
    expect(lead?.metaText).toMatch(/imprescindible/i);
    expect(lead?.metaText).toMatch(/\bsostenida\b/i);
    expect(lead?.metaText).toMatch(/depende de oportunidad/i);
    expect(lead?.metaText).not.toMatch(/\blogro\b/i);

    expect(tech?.metaText).toMatch(/peso 2/i);
    expect(tech?.metaText).not.toMatch(/depende de oportunidad/i);

    expect(culture?.metaText).toMatch(/peso 1/i);
    expect(culture?.metaText).not.toMatch(/depende de oportunidad/i);
  });

  it('muestra el texto de la pirámide una sola vez bajo la intro y antes de la lista cuando alguna expectativa del nivel depende de oportunidad', () => {
    const framework = {
      levels: LEVELS,
      dimensions: DIMENSIONS,
      expectations: [
        { levelId: 'l2', dimensionId: 'tech', text: 'Diseña sistemas críticos', weight: 2 },
        { levelId: 'l2', dimensionId: 'mentor', text: 'Mentoriza a un junior', weight: 2, needsOpportunity: true },
        { levelId: 'l2', dimensionId: 'lead', text: 'Lidera un equipo', weight: 3, needsOpportunity: true },
      ],
    };

    const tree = renderExpectations({ framework });
    const fullText = textContent(tree);
    const list = walk(tree, (n) => n.tag === 'ul')[0];
    const introIdx = fullText.indexOf('Para avanzar a L2');
    const pyramidIdx = fullText.indexOf(PYRAMID_TEXT);
    const listStartIdx = fullText.indexOf('Excelencia técnica');

    expect(introIdx).toBeGreaterThanOrEqual(0);
    expect(pyramidIdx).toBeGreaterThan(introIdx);
    expect(listStartIdx).toBeGreaterThan(pyramidIdx);
    expect(fullText.indexOf(PYRAMID_TEXT, pyramidIdx + 1)).toBe(-1);
    expect(textContent(list)).not.toContain(PYRAMID_TEXT);
  });

  it('no muestra el texto de la pirámide si ninguna expectativa del nivel pintado depende de oportunidad, aunque otro nivel sí la tenga', () => {
    const framework = {
      levels: LEVELS,
      dimensions: DIMENSIONS,
      expectations: [
        { levelId: 'l2', dimensionId: 'tech', text: 'Diseña servicios sólidos', weight: 2, needsOpportunity: false },
        { levelId: 'l2', dimensionId: 'product', text: 'Entiende impacto de negocio', weight: 1, needsOpportunity: 'true' },
        { levelId: 'l3', dimensionId: 'lead', text: 'Lidera varios equipos', weight: 3, needsOpportunity: true },
      ],
    };

    const tree = renderExpectations({ framework });
    const fullText = textContent(tree);

    expect(fullText).toContain('Para avanzar a L2');
    expect(fullText).not.toContain(PYRAMID_TEXT);
    expect(fullText).not.toMatch(/Los niveles altos piden un hueco/i);
  });

  it('usa las celdas del levelId indicado tanto para la meta de cada fila como para el texto de la pirámide', () => {
    const framework = {
      levels: LEVELS,
      dimensions: [DIMENSIONS[0], DIMENSIONS[5]],
      expectations: [
        { levelId: 'l2', dimensionId: 'tech', text: 'Código sólido en L2', weight: 2, kind: 'achievement', needsOpportunity: false },
        { levelId: 'l2', dimensionId: 'lead', text: 'Colabora en L2', weight: 1, kind: 'achievement', needsOpportunity: false },
        { levelId: 'l3', dimensionId: 'tech', text: 'Criterio técnico sostenido en L3', weight: 3, kind: 'sustained', needsOpportunity: false },
        { levelId: 'l3', dimensionId: 'lead', text: 'Lidera un dominio en L3', weight: 3, core: true, kind: 'sustained', needsOpportunity: true },
      ],
    };

    const l2Tree = renderExpectations({ framework, levelId: 'l2' });
    const l2Rows = expectationRowMap(l2Tree);
    const l3Tree = renderExpectations({ framework, levelId: 'l3' });
    const l3Rows = expectationRowMap(l3Tree);

    const l3Tech = l3Rows.find((r) => r.dimText.includes('Excelencia técnica'));
    const l3Lead = l3Rows.find((r) => r.dimText.includes('Liderazgo de equipo'));

    expect(textContent(l2Tree)).not.toContain(PYRAMID_TEXT);
    expect(l2Rows.every((r) => !/\bsostenida\b/i.test(r.metaText) && !/depende de oportunidad/i.test(r.metaText))).toBe(true);

    expect(textContent(l3Tree)).toContain(PYRAMID_TEXT);
    expect(l3Tech?.metaText).toMatch(/\bsostenida\b/i);
    expect(l3Tech?.metaText).not.toMatch(/depende de oportunidad/i);
    expect(l3Lead?.metaText).toMatch(/\bsostenida\b/i);
    expect(l3Lead?.metaText).toMatch(/depende de oportunidad/i);
    expect(l3Lead?.metaText).toMatch(/imprescindible/i);
  });

  it('mantiene las marcas en la meta de la cabecera aunque la fila tenga una reclamación con historial', () => {
    const framework = {
      levels: LEVELS,
      dimensions: [DIMENSIONS[5]],
      expectations: [
        { levelId: 'l2', dimensionId: 'lead', text: 'Lidera una iniciativa transversal', weight: 3, kind: 'sustained', needsOpportunity: true },
      ],
    };
    const claim = {
      id: 'l2__lead',
      levelId: 'l2',
      dimensionId: 'lead',
      status: 'claimed',
      evidence: { text: 'MARKER_EVIDENCE_HU33', links: [] },
      by: { uid: 'u-dev', name: 'Dev' },
      at: '2026-10-01T09:00:00Z',
      reviews: { first: { decision: 'accept', reason: 'Bien hecho', by: { uid: 'u-em', name: 'Eva' }, at: '2026-10-02T09:00:00Z' } },
    };

    const tree = renderExpectations({ framework, claims: [claim] });
    const [lead] = expectationRowMap(tree);

    expect(lead?.metaText).toMatch(/peso 3/i);
    expect(lead?.metaText).toMatch(/\bsostenida\b/i);
    expect(lead?.metaText).toMatch(/depende de oportunidad/i);
    expect(textContent(tree)).toContain(PYRAMID_TEXT);
  });
});
