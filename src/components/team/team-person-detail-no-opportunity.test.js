/**
 * <team-person-detail> · control «Sin oportunidad por ahora» en el avance de
 * nivel (HU-0031):
 * - En expectativas no cumplidas que dependen de oportunidad aparece la casilla
 *   «Sin oportunidad por ahora»; en las cumplidas o que no dependen, no.
 * - Marcar o desmarcar actualiza el borrador con autor y fecha sin mutar la
 *   base, y el botón «Guardar avance» persiste pasando `base` a
 *   `saveLevelAssessment`.
 * - Marcarla no cambia el porcentaje ni propone subida de nivel.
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

// ── Helpers para inspeccionar TemplateResult de Lit sin montar DOM ────────────

const VOID_TAGS = new Set(['input', 'br', 'hr', 'img', 'meta', 'link', 'area', 'base', 'col', 'embed', 'param', 'source', 'track', 'wbr']);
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
  return (node.children ?? []).map(textContent).join(' ').replaceAll(/\s+/gu, ' ').trim();
}

function isChecked(el) {
  if (!el) return undefined;
  if ('.checked' in el.attrs) return Boolean(el.attrs['.checked']);
  if ('?checked' in el.attrs) return Boolean(el.attrs['?checked']);
  if ('checked' in el.attrs) return el.attrs.checked !== false && el.attrs.checked !== 'false';
  return false;
}

function findRowByDimension(tree, dimName) {
  return walk(tree, (n) => n.tag === 'li' && /\bassess-row\b/u.test(String(n.attrs.class ?? '')))
    .find((li) => textContent(li).includes(dimName)) ?? null;
}

function findNoOpportunityCheckbox(row) {
  if (!row) return null;
  const pattern = /sin oportunidad por ahora/i;
  for (const label of walk(row, (n) => n.tag === 'label')) {
    if (!pattern.test(textContent(label))) continue;
    const nested = walk(label, (n) => n.tag === 'input' && n.attrs.type === 'checkbox')[0];
    if (nested) return nested;
    if (typeof label.attrs.for === 'string') {
      const linked = walk(row, (n) => n.tag === 'input' && n.attrs.type === 'checkbox' && n.attrs.id === label.attrs.for)[0];
      if (linked) return linked;
    }
  }
  return walk(row, (n) => n.tag === 'input' && n.attrs.type === 'checkbox' && pattern.test(String(n.attrs['aria-label'] ?? '')))[0] ?? null;
}

function changeHandlerOf(inputEl) {
  return inputEl?.attrs['@change'] ?? inputEl?.attrs['@input'] ?? null;
}

function findButton(node, labelPattern) {
  return walk(node, (n) => n.tag === 'button' && labelPattern.test(textContent(n)))[0] ?? null;
}

// ── Fixtures ──────────────────────────────────────────────────────────────────

const framework = {
  levels: [
    { id: 'l1', code: 'L1', title: 'Junior', trackId: 'ic', order: 1 },
    { id: 'l2', code: 'L2', title: 'Mid', trackId: 'ic', order: 2 },
  ],
  dimensions: [
    { id: 'tech', name: 'Técnica', order: 1 },
    { id: 'lead', name: 'Liderazgo', order: 2 },
    { id: 'design', name: 'Diseño', order: 3 },
    { id: 'product', name: 'Producto', order: 4 },
    { id: 'execution', name: 'Ejecución', order: 5 },
  ],
  expectations: [
    { levelId: 'l2', dimensionId: 'tech', text: 'Diseña un servicio', weight: 2, needsOpportunity: true },
    { levelId: 'l2', dimensionId: 'lead', text: 'Mentoriza a una persona', weight: 2, needsOpportunity: true },
    { levelId: 'l2', dimensionId: 'design', text: 'Lidera un rediseño', weight: 2, needsOpportunity: true },
    { levelId: 'l2', dimensionId: 'product', text: 'Prioriza el alcance', weight: 3, needsOpportunity: false },
    { levelId: 'l2', dimensionId: 'execution', text: 'Entrega con ritmo', weight: 1 },
  ],
};

async function loadInstance(initialAssessment, customFramework = framework) {
  assess.getPersonSubLevel.mockResolvedValue(null);
  assess.getLevelAssessment.mockResolvedValue(initialAssessment);
  assess.listLevelAssessments.mockResolvedValue([initialAssessment]);
  assess.saveLevelAssessment.mockResolvedValue();

  const instance = Object.assign(Object.create(TeamPersonDetail.prototype), {
    requestUpdate: () => {},
    person: { id: 'p-1', levelId: 'l1' },
    framework: customFramework,
  });
  await instance._loadLevelProgress();
  return instance;
}

describe('<team-person-detail> · control «Sin oportunidad por ahora» (HU-0031)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('aparece en expectativas no cumplidas que dependen de oportunidad y no en las cumplidas ni en las que no dependen', async () => {
    const initial = {
      levelId: 'l2',
      byDimension: {
        lead: { meets: false, note: '', by: null, at: null },
        design: { meets: true, note: 'Hecho', by: null, at: null },
        product: { meets: false, note: '', by: null, at: null },
        execution: { meets: true, note: '', by: null, at: null },
      },
      closures: [],
      noOpportunity: {
        lead: { by: { uid: 'u-head', name: 'Hache' }, at: '2026-10-01T08:00:00Z' },
      },
    };
    const instance = await loadInstance(initial);
    const tree = parseLit(instance._renderLevelProgress());

    const techBox = findNoOpportunityCheckbox(findRowByDimension(tree, 'Técnica'));
    const leadBox = findNoOpportunityCheckbox(findRowByDimension(tree, 'Liderazgo'));
    const designBox = findNoOpportunityCheckbox(findRowByDimension(tree, 'Diseño'));
    const productBox = findNoOpportunityCheckbox(findRowByDimension(tree, 'Producto'));
    const executionBox = findNoOpportunityCheckbox(findRowByDimension(tree, 'Ejecución'));

    expect(techBox).not.toBeNull();
    expect(isChecked(techBox)).toBe(false);
    expect(leadBox).not.toBeNull();
    expect(isChecked(leadBox)).toBe(true);
    expect(designBox).toBeNull();
    expect(productBox).toBeNull();
    expect(executionBox).toBeNull();
  });

  it('al pasar una expectativa que depende de oportunidad a Cumple la casilla desaparece y reaparece al volver a Todavía no', async () => {
    const initial = { levelId: 'l2', byDimension: {}, closures: [], noOpportunity: {} };
    const instance = await loadInstance(initial);

    const beforeTree = parseLit(instance._renderLevelProgress());
    const techRowBefore = findRowByDimension(beforeTree, 'Técnica');
    expect(findNoOpportunityCheckbox(techRowBefore)).not.toBeNull();

    findButton(techRowBefore, /^Cumple$/i).attrs['@click']();
    const metTree = parseLit(instance._renderLevelProgress());
    const techRowMet = findRowByDimension(metTree, 'Técnica');
    expect(findNoOpportunityCheckbox(techRowMet)).toBeNull();

    findButton(techRowMet, /^Todavía no$/i).attrs['@click']();
    const unmetTree = parseLit(instance._renderLevelProgress());
    expect(findNoOpportunityCheckbox(findRowByDimension(unmetTree, 'Técnica'))).not.toBeNull();
  });

  it('marcar la casilla actualiza el borrador con autor y fecha sin mutar la base y queda marcada en el render', async () => {
    const initial = {
      levelId: 'l2',
      byDimension: { product: { meets: true, note: 'Evidencia', by: null, at: null } },
      closures: [],
      noOpportunity: {},
    };
    const instance = await loadInstance(initial);
    const tree = parseLit(instance._renderLevelProgress());
    const checkbox = findNoOpportunityCheckbox(findRowByDimension(tree, 'Técnica'));
    const onChange = changeHandlerOf(checkbox);

    expect(typeof onChange).toBe('function');

    const before = Date.now();
    onChange({ target: { checked: true }, currentTarget: { checked: true } });
    const after = Date.now();

    const mark = instance._progressDraft?.noOpportunity?.tech;
    expect(instance._progressDraft).not.toBe(initial);
    expect(mark?.by).toEqual({ uid: 'u-em', name: 'Eva EM' });
    expect(typeof mark?.at).toBe('string');
    expect(Date.parse(mark?.at)).toBeGreaterThanOrEqual(before);
    expect(Date.parse(mark?.at)).toBeLessThanOrEqual(after);
    expect(instance._progressDraft.byDimension).toEqual(initial.byDimension);
    expect(initial.noOpportunity).toEqual({});
    expect(instance._progressSaved).toBe(false);

    const nextTree = parseLit(instance._renderLevelProgress());
    expect(isChecked(findNoOpportunityCheckbox(findRowByDimension(nextTree, 'Técnica')))).toBe(true);
  });

  it('desmarcar la casilla quita la dimensión del borrador sin mutar la base ni otras marcas', async () => {
    const headTech = { by: { uid: 'u-head', name: 'Hache' }, at: '2026-10-01T08:00:00Z' };
    const headLead = { by: { uid: 'u-head', name: 'Hache' }, at: '2026-10-01T09:00:00Z' };
    const initial = {
      levelId: 'l2',
      byDimension: {},
      closures: [],
      noOpportunity: { tech: headTech, lead: headLead },
    };
    const instance = await loadInstance(initial);
    const tree = parseLit(instance._renderLevelProgress());
    const checkbox = findNoOpportunityCheckbox(findRowByDimension(tree, 'Técnica'));
    const onChange = changeHandlerOf(checkbox);

    expect(isChecked(checkbox)).toBe(true);
    expect(typeof onChange).toBe('function');

    onChange({ target: { checked: false }, currentTarget: { checked: false } });

    expect(Object.hasOwn(instance._progressDraft?.noOpportunity ?? {}, 'tech')).toBe(false);
    expect(instance._progressDraft?.noOpportunity?.lead).toEqual(headLead);
    expect(initial.noOpportunity.tech).toEqual(headTech);
    expect(instance._progressSaved).toBe(false);

    const nextTree = parseLit(instance._renderLevelProgress());
    expect(isChecked(findNoOpportunityCheckbox(findRowByDimension(nextTree, 'Técnica')))).toBe(false);
    expect(isChecked(findNoOpportunityCheckbox(findRowByDimension(nextTree, 'Liderazgo')))).toBe(true);
  });

  it('el botón Guardar avance guarda con saveLevelAssessment pasando base antes y después de marcar y desmarcar', async () => {
    const initial = { levelId: 'l2', byDimension: {}, closures: [], noOpportunity: {} };
    const instance = await loadInstance(initial);

    const tree1 = parseLit(instance._renderLevelProgress());
    const techChange1 = changeHandlerOf(findNoOpportunityCheckbox(findRowByDimension(tree1, 'Técnica')));
    expect(typeof techChange1).toBe('function');
    techChange1({ target: { checked: true }, currentTarget: { checked: true } });

    const saveBtn1 = findButton(parseLit(instance._renderLevelProgress()), /Guardar avance/i);
    expect(saveBtn1).not.toBeNull();
    await saveBtn1.attrs['@click']();
    await Promise.resolve();

    expect(assess.saveLevelAssessment).toHaveBeenCalledTimes(1);
    const [personId1, levelId1, saved1, author1, options1] = assess.saveLevelAssessment.mock.calls[0];
    expect([personId1, levelId1]).toEqual(['p-1', 'l2']);
    expect(author1).toEqual({ uid: 'u-em', name: 'Eva EM' });
    expect(saved1.noOpportunity?.tech?.by).toEqual({ uid: 'u-em', name: 'Eva EM' });
    expect(typeof saved1.noOpportunity?.tech?.at).toBe('string');
    expect(options1?.base).toEqual(initial);
    expect(options1?.base?.noOpportunity).toEqual({});

    const tree2 = parseLit(instance._renderLevelProgress());
    const techChange2 = changeHandlerOf(findNoOpportunityCheckbox(findRowByDimension(tree2, 'Técnica')));
    expect(typeof techChange2).toBe('function');
    techChange2({ target: { checked: false }, currentTarget: { checked: false } });

    const saveBtn2 = findButton(parseLit(instance._renderLevelProgress()), /Guardar avance/i);
    await saveBtn2.attrs['@click']();
    await Promise.resolve();

    expect(assess.saveLevelAssessment).toHaveBeenCalledTimes(2);
    const [personId2, levelId2, saved2, author2, options2] = assess.saveLevelAssessment.mock.calls[1];
    expect([personId2, levelId2]).toEqual(['p-1', 'l2']);
    expect(author2).toEqual({ uid: 'u-em', name: 'Eva EM' });
    expect(Object.hasOwn(saved2.noOpportunity ?? {}, 'tech')).toBe(false);
    expect(options2?.base?.noOpportunity?.tech).toEqual(saved1.noOpportunity.tech);
  });

  it('marcar Sin oportunidad por ahora no cambia el porcentaje ni propone subida de nivel', async () => {
    const twoExpFramework = {
      levels: framework.levels,
      dimensions: [
        { id: 'product', name: 'Producto', order: 1 },
        { id: 'tech', name: 'Técnica', order: 2 },
      ],
      expectations: [
        { levelId: 'l2', dimensionId: 'product', text: 'Prioriza', weight: 3, needsOpportunity: false },
        { levelId: 'l2', dimensionId: 'tech', text: 'Diseña', weight: 1, needsOpportunity: true },
      ],
    };
    const initial = {
      levelId: 'l2',
      byDimension: {
        product: { meets: true, note: '', by: null, at: null },
        tech: { meets: false, note: '', by: null, at: null },
      },
      closures: [],
      noOpportunity: {},
    };
    const instance = await loadInstance(initial, twoExpFramework);

    const beforeTree = parseLit(instance._renderLevelProgress());
    const suggestBefore = textContent(walk(beforeTree, (n) => n.tag === 'p' && /\bsuggest\b/u.test(String(n.attrs.class ?? '')))[0]);
    expect(suggestBefore).toContain('75 %');
    expect(suggestBefore).toContain('3 de 4 puntos');
    expect(textContent(beforeTree)).not.toMatch(/toca plantear la subida|Cumple el 100\s*%/i);

    const onChange = changeHandlerOf(findNoOpportunityCheckbox(findRowByDimension(beforeTree, 'Técnica')));
    expect(typeof onChange).toBe('function');
    onChange({ target: { checked: true }, currentTarget: { checked: true } });

    const afterTree = parseLit(instance._renderLevelProgress());
    const suggestAfter = textContent(walk(afterTree, (n) => n.tag === 'p' && /\bsuggest\b/u.test(String(n.attrs.class ?? '')))[0]);
    expect(suggestAfter).toBe(suggestBefore);
    expect(textContent(afterTree)).not.toMatch(/toca plantear la subida|Cumple el 100\s*%/i);
    expect(instance._progressCompletion).toMatchObject({ earned: 3, total: 4, pct: 75 });
    expect(instance._progressDraft?.byDimension?.tech?.meets).not.toBe(true);
  });
});
