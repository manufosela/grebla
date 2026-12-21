/**
 * Tests de la lógica del framework de carrera en superadmin-panel (RMR-TSK-0229):
 * alta de nivel pre-asignada a un track y reordenación de niveles DENTRO de su
 * track (no en la lista global). Se ejercitan los métodos reales del prototipo
 * sobre un `this` mínimo, sin montar el componente Lit (que arrastraría Firebase
 * y un DOM): lo que se verifica es la manipulación del modelo, no el render.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SuperadminPanel } from './superadmin-panel.js';

const { _addLevel, _moveLevelInTrack, _patchFramework } = SuperadminPanel.prototype;

/** Crea un `this` mínimo con un framework de ejemplo (2 tracks, niveles en cada uno). */
function makeCtx() {
  return {
    _framework: {
      tracks: [
        { id: 'ic', name: 'Individual Contributor', order: 1, description: '' },
        { id: 'tl', name: 'Tech Lead', order: 2, description: '' },
      ],
      levels: [
        { id: 'l1', code: 'L1', title: 'Junior', trackId: 'ic', order: 1, branchesFrom: null },
        { id: 'l2', code: 'L2', title: 'Mid', trackId: 'ic', order: 2, branchesFrom: null },
        { id: 'l3', code: 'L3', title: 'Senior', trackId: 'ic', order: 3, branchesFrom: null },
        { id: 'l4', code: 'L4', title: 'Staff', trackId: 'tl', order: 4, branchesFrom: null },
      ],
    },
    _fwNew: { track: '', discipline: '', dimension: '', levelCode: '', levelTitle: '' },
    _fwError: '',
    _fwNotice: '',
    _patchFramework,
  };
}

/** order de un nivel por id, para comparar reordenaciones. */
const orderOf = (ctx, id) => ctx._framework.levels.find((l) => l.id === id).order;

describe('_addLevel: alta de nivel pre-asignada a un track', () => {
  let ctx;
  beforeEach(() => { ctx = makeCtx(); });

  it('asigna el track indicado cuando existe', () => {
    ctx._fwNew = { ...ctx._fwNew, levelCode: 'L5', levelTitle: 'Principal' };
    _addLevel.call(ctx, 'tl');
    const added = ctx._framework.levels.at(-1);
    expect(added.trackId).toBe('tl');
    expect(added.code).toBe('L5');
    expect(ctx._framework.levels).toHaveLength(5);
  });

  it('cae al primer track si el track indicado no existe', () => {
    ctx._fwNew = { ...ctx._fwNew, levelCode: 'L9', levelTitle: 'Fantasma' };
    _addLevel.call(ctx, 'no-existe');
    expect(ctx._framework.levels.at(-1).trackId).toBe('ic');
  });

  it('no añade nada y marca error si falta código o título', () => {
    ctx._fwNew = { ...ctx._fwNew, levelCode: '', levelTitle: 'Sin código' };
    _addLevel.call(ctx, 'ic');
    expect(ctx._framework.levels).toHaveLength(4);
    expect(ctx._fwError).not.toBe('');
  });
});

describe('_moveLevelInTrack: reordena solo dentro del track', () => {
  let ctx;
  beforeEach(() => { ctx = makeCtx(); });

  it('intercambia el order con el vecino del mismo track', () => {
    const beforeL1 = orderOf(ctx, 'l1');
    const beforeL2 = orderOf(ctx, 'l2');
    _moveLevelInTrack.call(ctx, 'ic', 'l1', 1); // baja L1
    expect(orderOf(ctx, 'l1')).toBe(beforeL2);
    expect(orderOf(ctx, 'l2')).toBe(beforeL1);
  });

  it('nunca toca niveles de otro track (l4 en tl queda intacto)', () => {
    const beforeL4 = orderOf(ctx, 'l4');
    _moveLevelInTrack.call(ctx, 'ic', 'l3', 1); // L3 es el último de ic → no-op
    expect(orderOf(ctx, 'l4')).toBe(beforeL4);
    // el track ic no cambia porque L3 ya es el último
    expect(ctx._framework.levels.filter((l) => l.trackId === 'ic').map((l) => l.id))
      .toEqual(['l1', 'l2', 'l3']);
  });

  it('es no-op en el borde superior', () => {
    const snapshot = ctx._framework.levels.map((l) => [l.id, l.order]);
    _moveLevelInTrack.call(ctx, 'ic', 'l1', -1); // L1 ya es el primero
    expect(ctx._framework.levels.map((l) => [l.id, l.order])).toEqual(snapshot);
  });
});

/**
 * Peso e «imprescindible» de una expectativa (RMR-PCS-0044): el framework es
 * quien los fija. Se ejercita el modelo, no el render.
 */
describe('peso e imprescindible de la matriz de expectativas', () => {
  const { _patchExpectation, _expectationWeight, _expectationCore } = SuperadminPanel.prototype;
  let ctx;

  beforeEach(() => {
    ctx = makeCtx();
    ctx._framework.expectations = [
      { levelId: 'l2', dimensionId: 'tech', text: 'Diseña un servicio' },
      { levelId: 'l2', dimensionId: 'product', text: 'Discute el alcance', weight: 3, core: true },
    ];
    ctx._expectationWeight = _expectationWeight;
    ctx._expectationCore = _expectationCore;
  });

  it('sin peso escrito, la celda vale 1 y no es imprescindible', () => {
    expect(_expectationWeight.call(ctx, 'l2', 'tech')).toBe(1);
    expect(_expectationCore.call(ctx, 'l2', 'tech')).toBe(false);
    expect(_expectationWeight.call(ctx, 'l2', 'product')).toBe(3);
    expect(_expectationCore.call(ctx, 'l2', 'product')).toBe(true);
  });

  it('cambia el peso y el imprescindible sin tocar el texto ni las demás celdas', () => {
    _patchExpectation.call(ctx, 'l2', 'tech', { weight: 2 });
    _patchExpectation.call(ctx, 'l2', 'tech', { core: true });
    expect(ctx._framework.expectations[0]).toEqual({ levelId: 'l2', dimensionId: 'tech', text: 'Diseña un servicio', weight: 2, core: true });
    expect(ctx._framework.expectations[1].weight).toBe(3);
  });

  it('una celda que no existe no se pondera: ponderar la nada no significa nada', () => {
    const antes = ctx._framework.expectations;
    _patchExpectation.call(ctx, 'l2', 'culture', { weight: 5 });
    expect(ctx._framework.expectations).toBe(antes);
  });
});

describe('_setExpectationWeight: el peso tecleado se valida, no se apaña', () => {
  const { _patchExpectation, _expectationWeight, _setExpectationWeight } = SuperadminPanel.prototype;
  let ctx;
  const input = (value) => ({ value: String(value) });

  beforeEach(() => {
    ctx = makeCtx();
    ctx._framework.expectations = [{ levelId: 'l2', dimensionId: 'tech', text: 'Diseña un servicio', weight: 2, core: false }];
    ctx._expectationWeight = _expectationWeight;
    ctx._patchExpectation = _patchExpectation;
  });

  it('acepta un entero dentro del rango', () => {
    _setExpectationWeight.call(ctx, 'l2', 'tech', input(5));
    expect(ctx._framework.expectations[0].weight).toBe(5);
    expect(ctx._fwError).toBe('');
  });

  it('rechaza 0, decimales, vacío y pasarse de rango: avisa y devuelve el campo a su valor', () => {
    for (const malo of [0, 2.5, '', 10, -3, 'dos']) {
      const campo = input(malo);
      _setExpectationWeight.call(ctx, 'l2', 'tech', campo);
      expect(ctx._framework.expectations[0].weight).toBe(2); // sigue el de antes
      expect(ctx._fwError).toMatch(/peso/i);
      expect(campo.value).toBe('2'); // el campo vuelve a lo guardado
    }
  });
});

// ── Helpers para inspeccionar TemplateResult de Lit sin montar DOM ────────────

const VOID_TAGS = new Set(['input', 'br', 'hr', 'img', 'meta', 'link', 'area', 'base', 'col', 'embed', 'param', 'source', 'track', 'wbr']);
const TAG_RE = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9-]+)\s*>|<([a-zA-Z0-9-]+)((?:\s+(?:"[^"]*"|'[^']*'|[^"'<>])*?)?)(\/?)\s*>|([^<]+)/gu;
const ATTR_RE = /([.?@]?[a-zA-Z0-9_-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gu;
const EXACT_SLOT_RE = /^__SLOT_(\d+)__$/u;
const INLINE_SLOT_RE = /__SLOT_(\d+)__/gu;

/** Aplana un TemplateResult de Lit en marcado + slots de bindings dinámicos. */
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

/** Resuelve placeholders de slots en el valor de un atributo/binding de Lit. */
function resolveSlotValue(raw, slots) {
  const exact = EXACT_SLOT_RE.exec(raw);
  if (exact) return slots[Number(exact[1])];
  return raw.replaceAll(INLINE_SLOT_RE, (_, i) => String(slots[Number(i)] ?? ''));
}

/** Parsea los atributos de una etiqueta de apertura en un diccionario plano. */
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

/** Construye un árbol ligero de nodos a partir de un TemplateResult de Lit. */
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

/** Devuelve todos los elementos descendientes que cumplen `pred`. */
function walk(node, pred, out = []) {
  for (const child of node.children ?? []) {
    if (child.tag) {
      if (pred(child)) out.push(child);
      walk(child, pred, out);
    }
  }
  return out;
}

/** Texto normalizado de un subárbol. */
function textContent(node) {
  if (!node) return '';
  if (typeof node.text === 'string') return node.text;
  return (node.children ?? []).map(textContent).join(' ').replaceAll(/\s+/gu, ' ').trim();
}

/** Texto visible de un <label> excluyendo las <option> de un <select> interno. */
function directLabelText(node) {
  if (!node) return '';
  if (typeof node.text === 'string') return node.text;
  if (node.tag === 'select') return '';
  return (node.children ?? []).map(directLabelText).join(' ').replaceAll(/\s+/gu, ' ').trim();
}

/** Localiza un control por su <label> (envolvente o enlazado por for/id). */
function findLabeledControl(root, tag, labelPattern, extraPred = () => true) {
  for (const label of walk(root, (n) => n.tag === 'label')) {
    const text = directLabelText(label);
    if (!labelPattern.test(text)) continue;
    const control = walk(label, (n) => n.tag === tag && extraPred(n))[0];
    if (control) return { label, control, labelText: text };
  }
  for (const label of walk(root, (n) => n.tag === 'label' && typeof n.attrs.for === 'string')) {
    const text = textContent(label);
    if (!labelPattern.test(text)) continue;
    const control = walk(root, (n) => n.tag === tag && n.attrs.id === label.attrs.for && extraPred(n))[0];
    if (control) return { label, control, labelText: text };
  }
  return null;
}

/** Valor seleccionado de un <select> (soporta .value en <select> y/o ?selected en <option>). */
function selectValue(selectEl) {
  if (!selectEl) return undefined;
  const propVal = selectEl.attrs['.value'] ?? selectEl.attrs.value;
  const options = walk(selectEl, (n) => n.tag === 'option');
  const hasSelectedBinding = options.some((o) => '?selected' in o.attrs || '.selected' in o.attrs || 'selected' in o.attrs);
  const selectedOpt = options.find((o) => Boolean(o.attrs['?selected'] ?? o.attrs['.selected'] ?? o.attrs.selected));
  if (propVal !== undefined && hasSelectedBinding) {
    return selectedOpt && String(selectedOpt.attrs.value ?? selectedOpt.attrs['.value'] ?? '') === String(propVal)
      ? propVal
      : undefined;
  }
  if (propVal !== undefined) return propVal;
  return selectedOpt ? String(selectedOpt.attrs.value ?? selectedOpt.attrs['.value'] ?? '') : undefined;
}

/** Opciones { value, label } de un <select>. */
function selectOptions(selectEl) {
  if (!selectEl) return [];
  return walk(selectEl, (n) => n.tag === 'option').map((opt) => ({
    value: String(opt.attrs.value ?? opt.attrs['.value'] ?? ''),
    label: textContent(opt),
  }));
}

/** Estado disabled efectivo de un control (soporta ?disabled, .disabled y disabled). */
function isDisabled(el) {
  if (!el) return undefined;
  if ('?disabled' in el.attrs) return Boolean(el.attrs['?disabled']);
  if ('.disabled' in el.attrs) return Boolean(el.attrs['.disabled']);
  if ('disabled' in el.attrs) return el.attrs.disabled !== false && el.attrs.disabled !== 'false';
  return false;
}

/** Estado checked efectivo de un checkbox (soporta .checked, ?checked y checked). */
function isChecked(el) {
  if (!el) return undefined;
  if ('.checked' in el.attrs) return Boolean(el.attrs['.checked']);
  if ('?checked' in el.attrs) return Boolean(el.attrs['?checked']);
  if ('checked' in el.attrs) return el.attrs.checked !== false && el.attrs.checked !== 'false';
  return false;
}

/** Title explicativo en el <label>, el control o un hijo del <label>. */
function titleOf(found) {
  if (!found) return '';
  const direct = found.label.attrs.title ?? found.control.attrs.title;
  if (direct != null) return String(direct).trim();
  const child = walk(found.label, (n) => typeof n.attrs.title === 'string' && n.attrs.title.trim() !== '')[0];
  return child ? String(child.attrs.title).trim() : '';
}

/** Crea un `this` que hereda del prototipo de SuperadminPanel sin ejecutar LitElement. */
function makeRowCtx(expectations, { readOnly = false } = {}) {
  const ctx = Object.create(SuperadminPanel.prototype);
  Object.defineProperties(ctx, Object.getOwnPropertyDescriptors({
    _framework: {
      ...makeCtx()._framework,
      dimensions: [
        { id: 'tech', name: 'Técnica', order: 1, description: '' },
        { id: 'lead', name: 'Liderazgo', order: 2, description: '' },
      ],
      expectations,
    },
    readOnly,
    _fwError: '',
    _fwNotice: '',
  }));
  return ctx;
}

describe('_renderFwExpectationRow: tipo y depende de oportunidad (HU-0023)', () => {
  const dimTech = { id: 'tech', name: 'Técnica' };
  const dimLead = { id: 'lead', name: 'Liderazgo' };

  it('en celdas sin texto no pinta el select Tipo ni el checkbox depende de oportunidad', () => {
    const ctx = makeRowCtx([{ levelId: 'l2', dimensionId: 'lead', text: '' }]);
    const missingTree = parseLit(ctx._renderFwExpectationRow('l2', dimTech));
    const emptyTree = parseLit(ctx._renderFwExpectationRow('l2', dimLead));

    expect(findLabeledControl(missingTree, 'select', /\bTipo\b/i)).toBeNull();
    expect(findLabeledControl(missingTree, 'input', /depende de oportunidad/i, (n) => n.attrs.type === 'checkbox')).toBeNull();
    expect(findLabeledControl(emptyTree, 'select', /\bTipo\b/i)).toBeNull();
    expect(findLabeledControl(emptyTree, 'input', /depende de oportunidad/i, (n) => n.attrs.type === 'checkbox')).toBeNull();
  });

  it('en una celda con texto pinta el select Tipo junto a Peso e imprescindible con opciones Logro y Sostenida', () => {
    const ctx = makeRowCtx([{ levelId: 'l2', dimensionId: 'tech', text: 'Diseña un servicio' }]);
    const tree = parseLit(ctx._renderFwExpectationRow('l2', dimTech));

    const peso = findLabeledControl(tree, 'input', /\bPeso\b/i, (n) => n.attrs.type === 'number');
    const core = findLabeledControl(tree, 'input', /\bimprescindible\b/i, (n) => n.attrs.type === 'checkbox');
    const tipo = findLabeledControl(tree, 'select', /\bTipo\b/i);

    expect(peso).not.toBeNull();
    expect(core).not.toBeNull();
    expect(tipo).not.toBeNull();
    expect(selectOptions(tipo?.control)).toEqual([
      { value: 'achievement', label: 'Logro' },
      { value: 'sustained', label: 'Sostenida' },
    ]);
    expect(selectValue(tipo?.control)).toBe('achievement');
  });

  it('el select Tipo refleja expectationKind de la celda (sustained, achievement o valor desconocido cae a achievement)', () => {
    const sustainedCtx = makeRowCtx([{ levelId: 'l2', dimensionId: 'tech', text: 'Mantiene calidad', kind: 'sustained' }]);
    const achievementCtx = makeRowCtx([{ levelId: 'l2', dimensionId: 'tech', text: 'Lanza el servicio', kind: 'achievement' }]);
    const unknownCtx = makeRowCtx([{ levelId: 'l2', dimensionId: 'tech', text: 'Expectativa', kind: 'MARKER_KIND_HU23' }]);

    const sustainedTipo = findLabeledControl(parseLit(sustainedCtx._renderFwExpectationRow('l2', dimTech)), 'select', /\bTipo\b/i);
    const achievementTipo = findLabeledControl(parseLit(achievementCtx._renderFwExpectationRow('l2', dimTech)), 'select', /\bTipo\b/i);
    const unknownTipo = findLabeledControl(parseLit(unknownCtx._renderFwExpectationRow('l2', dimTech)), 'select', /\bTipo\b/i);

    expect(selectValue(sustainedTipo?.control)).toBe('sustained');
    expect(selectValue(achievementTipo?.control)).toBe('achievement');
    expect(selectValue(unknownTipo?.control)).toBe('achievement');
  });

  it('cambiar el select Tipo llama a _patchExpectation(levelId, dimensionId, { kind }) con achievement o sustained', () => {
    const ctx = makeRowCtx([{ levelId: 'l2', dimensionId: 'tech', text: 'Diseña un servicio', weight: 2, core: true }]);
    const patchSpy = vi.spyOn(ctx, '_patchExpectation');
    const tree = parseLit(ctx._renderFwExpectationRow('l2', dimTech));
    const tipo = findLabeledControl(tree, 'select', /\bTipo\b/i);
    const onChange = tipo?.control.attrs['@change'];

    expect(typeof onChange).toBe('function');

    onChange({ target: { value: 'sustained' }, currentTarget: { value: 'sustained' } });
    expect(patchSpy).toHaveBeenCalledWith('l2', 'tech', { kind: 'sustained' });
    expect(ctx._framework.expectations[0]).toMatchObject({ text: 'Diseña un servicio', weight: 2, core: true, kind: 'sustained' });

    onChange({ target: { value: 'achievement' }, currentTarget: { value: 'achievement' } });
    expect(patchSpy).toHaveBeenCalledWith('l2', 'tech', { kind: 'achievement' });
    expect(ctx._framework.expectations[0]).toMatchObject({ text: 'Diseña un servicio', weight: 2, core: true, kind: 'achievement' });
  });

  it('pinta el checkbox depende de oportunidad con title explicativo y marcado según needsOpportunity', () => {
    const unsetCtx = makeRowCtx([{ levelId: 'l2', dimensionId: 'tech', text: 'Mentoriza a un junior' }]);
    const falseCtx = makeRowCtx([{ levelId: 'l2', dimensionId: 'tech', text: 'Mentoriza a un junior', needsOpportunity: false }]);
    const trueCtx = makeRowCtx([{ levelId: 'l2', dimensionId: 'tech', text: 'Mentoriza a un junior', needsOpportunity: true }]);

    const oppUnset = findLabeledControl(parseLit(unsetCtx._renderFwExpectationRow('l2', dimTech)), 'input', /depende de oportunidad/i, (n) => n.attrs.type === 'checkbox');
    const oppFalse = findLabeledControl(parseLit(falseCtx._renderFwExpectationRow('l2', dimTech)), 'input', /depende de oportunidad/i, (n) => n.attrs.type === 'checkbox');
    const oppTrue = findLabeledControl(parseLit(trueCtx._renderFwExpectationRow('l2', dimTech)), 'input', /depende de oportunidad/i, (n) => n.attrs.type === 'checkbox');

    expect(oppUnset).not.toBeNull();
    expect(isChecked(oppUnset?.control)).toBe(false);
    expect(isChecked(oppFalse?.control)).toBe(false);
    expect(isChecked(oppTrue?.control)).toBe(true);

    const title = titleOf(oppTrue);
    expect(title.length).toBeGreaterThan(25);
    expect(title.toLowerCase()).not.toBe('depende de oportunidad');
    expect(title).toMatch(/hueco|mentorizar|liderar|oportunidad/i);
  });

  it('cambiar el checkbox depende de oportunidad llama a _patchExpectation con { needsOpportunity: checked }', () => {
    const ctx = makeRowCtx([{ levelId: 'l2', dimensionId: 'tech', text: 'Lidera un equipo', weight: 3 }]);
    const patchSpy = vi.spyOn(ctx, '_patchExpectation');
    const tree = parseLit(ctx._renderFwExpectationRow('l2', dimTech));
    const opp = findLabeledControl(tree, 'input', /depende de oportunidad/i, (n) => n.attrs.type === 'checkbox');
    const onChange = opp?.control.attrs['@change'];

    expect(typeof onChange).toBe('function');

    onChange({ target: { checked: true }, currentTarget: { checked: true } });
    expect(patchSpy).toHaveBeenCalledWith('l2', 'tech', { needsOpportunity: true });
    expect(ctx._framework.expectations[0]).toMatchObject({ text: 'Lidera un equipo', weight: 3, needsOpportunity: true });

    onChange({ target: { checked: false }, currentTarget: { checked: false } });
    expect(patchSpy).toHaveBeenCalledWith('l2', 'tech', { needsOpportunity: false });
    expect(ctx._framework.expectations[0]).toMatchObject({ text: 'Lidera un equipo', weight: 3, needsOpportunity: false });
  });

  it('en readOnly ambos controles quedan disabled igual que el peso', () => {
    const editableCtx = makeRowCtx([{ levelId: 'l2', dimensionId: 'tech', text: 'Diseña un servicio' }], { readOnly: false });
    const editableTree = parseLit(editableCtx._renderFwExpectationRow('l2', dimTech));

    const readOnlyCtx = makeRowCtx([{ levelId: 'l2', dimensionId: 'tech', text: 'Diseña un servicio' }], { readOnly: true });
    const readOnlyTree = parseLit(readOnlyCtx._renderFwExpectationRow('l2', dimTech));

    expect(isDisabled(findLabeledControl(editableTree, 'input', /\bPeso\b/i, (n) => n.attrs.type === 'number')?.control)).toBe(false);
    expect(isDisabled(findLabeledControl(editableTree, 'select', /\bTipo\b/i)?.control)).toBe(false);
    expect(isDisabled(findLabeledControl(editableTree, 'input', /depende de oportunidad/i, (n) => n.attrs.type === 'checkbox')?.control)).toBe(false);

    expect(isDisabled(findLabeledControl(readOnlyTree, 'input', /\bPeso\b/i, (n) => n.attrs.type === 'number')?.control)).toBe(true);
    expect(isDisabled(findLabeledControl(readOnlyTree, 'select', /\bTipo\b/i)?.control)).toBe(true);
    expect(isDisabled(findLabeledControl(readOnlyTree, 'input', /depende de oportunidad/i, (n) => n.attrs.type === 'checkbox')?.control)).toBe(true);
  });
});
