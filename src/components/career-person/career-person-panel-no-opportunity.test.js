/**
 * <career-person-panel> · casilla «Sin oportunidad por ahora» en el seguimiento
 * de nivel (HU-0032).
 *
 * Verifica:
 * 1. `_renderProgress` pasa `noOpportunity: noOpportunityFlags(this._assessment)`
 *    a `levelProgressFor`.
 * 2. Cada expectativa de `progress.missing` con `needsOpportunity` muestra la
 *    casilla «Sin oportunidad por ahora», marcada si la valoración la tiene y
 *    con «Lo marcó <nombre>»; las cumplidas o sin `needsOpportunity` no la tienen.
 * 3. La casilla solo está habilitada para quienes revisan a la persona
 *    (`careerReviewers.firstUid` o `secondUid`); para el resto, solo lectura.
 * 4. Al cambiarla guarda en el acto por `_save` con
 *    `saveLevelAssessment(persona, nivel, setNoOpportunity(this._assessment, dim, on, { by, at }), autor, { base: this._assessment })`.
 * 5. Marcarla no cambia `pct`, `earned` ni `readyToPromote`; `_closeAssessment`
 *    también pasa `{ base: this._assessment }`.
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

const progressSpy = vi.hoisted(() => ({ levelProgressFor: vi.fn() }));
let realLevelProgressFor;
vi.mock('../../tools/career/domain/levelProgress.js', async (importOriginal) => {
  const actual = await importOriginal();
  realLevelProgressFor = actual.levelProgressFor;
  progressSpy.levelProgressFor.mockImplementation((...args) => actual.levelProgressFor(...args));
  return { ...actual, levelProgressFor: progressSpy.levelProgressFor };
});

const { CareerPersonPanel } = await import('./career-person-panel.js');

// ── Helpers para inspeccionar TemplateResult de Lit sin montar DOM ────────────

const VOID_TAGS = new Set(['input', 'br', 'hr', 'img', 'meta', 'link', 'area', 'base', 'col', 'embed', 'param', 'source', 'track', 'wbr']);
const TAG_RE = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9-]+)\s*>|<([a-zA-Z0-9-]+)((?:\s+(?:"[^"]*"|'[^']*'|[^"'<>])*?)?)(\/?)\s*>|([^<]+)/gu;
const ATTR_RE = /([.?@]?[a-zA-Z0-9_-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gu;
const EXACT_SLOT_RE = /^__SLOT_(\d+)__$/u;
const INLINE_SLOT_RE = /__SLOT_(\d+)__/gu;
const NO_OPP_LABEL_RE = /sin oportunidad por ahora/i;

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

function isDisabled(el) {
  if (!el) return undefined;
  if ('?disabled' in el.attrs) return Boolean(el.attrs['?disabled']);
  if ('.disabled' in el.attrs) return Boolean(el.attrs['.disabled']);
  if ('disabled' in el.attrs) return el.attrs.disabled !== false && el.attrs.disabled !== 'false';
  return false;
}

function labelForCheckbox(root, input) {
  for (let p = input.parent; p && p.tag !== '#root'; p = p.parent) {
    if (p.tag === 'label') return p;
  }
  if (typeof input.attrs.id === 'string' && input.attrs.id !== '') {
    return walk(root, (n) => n.tag === 'label' && n.attrs.for === input.attrs.id)[0] ?? null;
  }
  return null;
}

function isNoOpportunityCheckbox(root, node) {
  if (node.tag !== 'input' || node.attrs.type !== 'checkbox') return false;
  const label = labelForCheckbox(root, node);
  if (label && NO_OPP_LABEL_RE.test(textContent(label))) return true;
  if (typeof node.attrs['aria-label'] === 'string' && NO_OPP_LABEL_RE.test(node.attrs['aria-label'])) return true;
  return false;
}

function findNoOpportunityControls(root) {
  const inputs = walk(root, (n) => isNoOpportunityCheckbox(root, n));
  return inputs.map((input) => {
    const label = labelForCheckbox(root, input);
    let container = label ?? input;
    for (let p = container.parent; p && p.tag !== '#root'; p = p.parent) {
      if (walk(p, (n) => isNoOpportunityCheckbox(root, n)).length === 1) container = p;
      else break;
    }
    return {
      input,
      label,
      rowText: textContent(container),
      checked: isChecked(input),
      disabled: isDisabled(input),
      onChange: input.attrs['@change'],
    };
  });
}

// ── Fixtures ──────────────────────────────────────────────────────────────────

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
    { levelId: 'l2', dimensionId: 'tech', text: 'Diseña servicios sólidos', weight: 3, needsOpportunity: false },
    { levelId: 'l2', dimensionId: 'lead', text: 'Lidera un proyecto transversal', weight: 3, needsOpportunity: true },
    { levelId: 'l2', dimensionId: 'mentor', text: 'Mentoriza a una persona junior', weight: 2, needsOpportunity: true },
    { levelId: 'l2', dimensionId: 'arch', text: 'Define arquitectura crítica', weight: 2, needsOpportunity: true },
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

const emptyAssessment = (extra = {}) => ({
  levelId: 'l2',
  byDimension: {},
  closures: [],
  noOpportunity: {},
  ...extra,
});

function makePanel(extra = {}) {
  const ctx = Object.create(CareerPersonPanel.prototype);
  Object.defineProperties(ctx, Object.getOwnPropertyDescriptors({
    requestUpdate: () => {},
    person: PERSON,
    framework: FRAMEWORK,
    section: 'seguimiento',
    canAssess: false,
    _claims: [],
    _assessment: emptyAssessment(),
    _entries: [],
    _objectives: [],
    _dialog: null,
    _request: null,
    _busy: false,
    _error: '',
    ...extra,
  }));
  return ctx;
}

describe('<career-person-panel> · Sin oportunidad por ahora en seguimiento (HU-0032)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    progressSpy.levelProgressFor.mockImplementation((...args) => realLevelProgressFor(...args));
    auth.getCurrentUser.mockReturnValue({ uid: 'u-em', displayName: 'Eva Manager' });
    claimsLib.listClaims.mockResolvedValue([]);
    assessLib.getLevelAssessment.mockResolvedValue(emptyAssessment());
    assessLib.saveLevelAssessment.mockResolvedValue();
    evidenceLib.listEvidence.mockResolvedValue([]);
    objectivesLib.listObjectives.mockResolvedValue([]);
  });

  it('_renderProgress pasa noOpportunity: noOpportunityFlags(this._assessment) a levelProgressFor', () => {
    const withMark = makePanel({
      _assessment: emptyAssessment({
        noOpportunity: { lead: { by: { uid: 'u-em', name: 'Eva Manager' }, at: '2026-10-01T08:00:00Z' } },
      }),
    });
    withMark._renderProgress();

    expect(progressSpy.levelProgressFor).toHaveBeenCalledTimes(1);
    expect(progressSpy.levelProgressFor.mock.calls[0][0].noOpportunity).toEqual({ lead: true });

    progressSpy.levelProgressFor.mockClear();
    const withoutAssessment = makePanel({ _assessment: null });
    withoutAssessment._renderProgress();

    expect(progressSpy.levelProgressFor).toHaveBeenCalledTimes(1);
    expect(progressSpy.levelProgressFor.mock.calls[0][0].noOpportunity).toEqual({});
  });

  it('pinta la casilla Sin oportunidad por ahora solo en expectativas de progress.missing con needsOpportunity, marcada y con Lo marcó <nombre>', () => {
    const panel = makePanel({
      _claims: [acceptedClaim('arch')],
      _assessment: emptyAssessment({
        noOpportunity: {
          lead: { by: { uid: 'u-em', name: 'Eva Manager' }, at: '2026-10-01T09:00:00Z' },
          arch: { by: { uid: 'u-em', name: 'Eva Manager' }, at: '2026-09-01T09:00:00Z' },
          tech: { by: { uid: 'u-em', name: 'Eva Manager' }, at: '2026-09-02T09:00:00Z' },
        },
      }),
    });

    const controls = findNoOpportunityControls(parseLit(panel._renderProgress()));
    const leadCtrl = controls.find((c) => /Liderazgo|Lidera un proyecto/i.test(c.rowText));
    const mentorCtrl = controls.find((c) => /Mentor[ií]a|Mentoriza a una persona/i.test(c.rowText));

    expect(controls).toHaveLength(2);
    expect(leadCtrl).toBeDefined();
    expect(leadCtrl?.checked).toBe(true);
    expect(leadCtrl?.rowText).toMatch(/Lo marc[oó]\s+Eva Manager/i);

    expect(mentorCtrl).toBeDefined();
    expect(mentorCtrl?.checked).toBe(false);
    expect(mentorCtrl?.rowText).not.toMatch(/Lo marc[oó]/i);
    expect(controls.some((c) => /T[eé]cnica|Diseña servicios/i.test(c.rowText))).toBe(false);
    expect(controls.some((c) => /Arquitectura|Define arquitectura/i.test(c.rowText))).toBe(false);
  });

  it('no pinta ninguna casilla Sin oportunidad por ahora si todas las expectativas que dependen de oportunidad están cumplidas', () => {
    const panel = makePanel({
      _claims: [acceptedClaim('lead'), acceptedClaim('mentor'), acceptedClaim('arch')],
    });

    const controls = findNoOpportunityControls(parseLit(panel._renderProgress()));

    expect(controls).toHaveLength(0);
  });

  it('habilita la casilla para quienes revisan a la persona (careerReviewers.firstUid y secondUid)', () => {
    const panel = makePanel({ _claims: [acceptedClaim('arch')] });

    auth.getCurrentUser.mockReturnValue({ uid: 'u-em', displayName: 'Eva Manager' });
    const firstControls = findNoOpportunityControls(parseLit(panel._renderProgress()));

    auth.getCurrentUser.mockReturnValue({ uid: 'u-head', displayName: 'Hugo Head' });
    const secondControls = findNoOpportunityControls(parseLit(panel._renderProgress()));

    expect(firstControls).toHaveLength(2);
    expect(firstControls.every((c) => c.disabled === false)).toBe(true);
    expect(secondControls).toHaveLength(2);
    expect(secondControls.every((c) => c.disabled === false)).toBe(true);
  });

  it('deja la casilla en solo lectura (disabled) para quien no revisa: la propia persona, otro usuario, sin sesión o sin revisores', () => {
    const markedAssessment = emptyAssessment({
      noOpportunity: {
        lead: { by: { uid: 'u-em', name: 'Eva Manager' }, at: '2026-10-01T09:00:00Z' },
      },
    });
    const panel = makePanel({ _claims: [acceptedClaim('arch')], _assessment: markedAssessment });

    auth.getCurrentUser.mockReturnValue({ uid: 'u-dev', displayName: 'Dev' });
    const selfControls = findNoOpportunityControls(parseLit(panel._renderProgress()));
    const selfLead = selfControls.find((c) => /Liderazgo|Lidera un proyecto/i.test(c.rowText));

    auth.getCurrentUser.mockReturnValue({ uid: 'u-other', displayName: 'Otro' });
    const otherControls = findNoOpportunityControls(parseLit(panel._renderProgress()));

    auth.getCurrentUser.mockReturnValue(null);
    const anonControls = findNoOpportunityControls(parseLit(panel._renderProgress()));

    auth.getCurrentUser.mockReturnValue({ uid: 'u-em', displayName: 'Eva Manager' });
    const noReviewersPanel = makePanel({
      person: { ...PERSON, careerReviewers: {} },
      _claims: [acceptedClaim('arch')],
      _assessment: markedAssessment,
    });
    const noReviewersControls = findNoOpportunityControls(parseLit(noReviewersPanel._renderProgress()));

    expect(selfControls).toHaveLength(2);
    expect(selfControls.every((c) => c.disabled === true)).toBe(true);
    expect(selfLead?.checked).toBe(true);
    expect(selfLead?.rowText).toMatch(/Lo marc[oó]\s+Eva Manager/i);

    expect(otherControls).toHaveLength(2);
    expect(otherControls.every((c) => c.disabled === true)).toBe(true);

    expect(anonControls).toHaveLength(2);
    expect(anonControls.every((c) => c.disabled === true)).toBe(true);

    expect(noReviewersControls).toHaveLength(2);
    expect(noReviewersControls.every((c) => c.disabled === true)).toBe(true);
  });

  it('al marcar la casilla guarda en el acto por _save con setNoOpportunity(..., true, { by, at }), autor y { base: this._assessment }', async () => {
    const initialAssessment = emptyAssessment({
      byDimension: { tech: { meets: false, note: 'MARKER_NOTE_HU32', by: null, at: null } },
      noOpportunity: { lead: { by: { uid: 'u-head', name: 'Hugo Head' }, at: '2026-10-01T08:00:00Z' } },
    });
    const panel = makePanel({ _claims: [acceptedClaim('arch')], _assessment: initialAssessment });
    const saveSpy = vi.spyOn(panel, '_save');

    let persisted = null;
    assessLib.saveLevelAssessment.mockImplementation(async (_personId, _levelId, nextAssessment) => {
      persisted = nextAssessment;
    });
    assessLib.getLevelAssessment.mockImplementation(async () => persisted);

    const controls = findNoOpportunityControls(parseLit(panel._renderProgress()));
    const mentorCtrl = controls.find((c) => /Mentor[ií]a|Mentoriza a una persona/i.test(c.rowText));

    expect(typeof mentorCtrl?.onChange).toBe('function');

    await mentorCtrl.onChange({ target: { checked: true }, currentTarget: { checked: true } });
    await saveSpy.mock.results[0]?.value;

    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(assessLib.saveLevelAssessment).toHaveBeenCalledTimes(1);

    const [personId, levelId, saved, savedAuthor, options] = assessLib.saveLevelAssessment.mock.calls[0];
    expect(personId).toBe('dev');
    expect(levelId).toBe('l2');
    expect(savedAuthor).toEqual({ uid: 'u-em', name: 'Eva Manager' });
    expect(options).toEqual({ base: initialAssessment });
    expect(options?.base).toBe(initialAssessment);
    expect(saved).not.toBe(initialAssessment);
    expect(saved.byDimension).toEqual(initialAssessment.byDimension);
    expect(saved.closures).toEqual(initialAssessment.closures);
    expect(saved.noOpportunity.lead).toEqual(initialAssessment.noOpportunity.lead);
    expect(saved.noOpportunity.mentor?.by).toEqual({ uid: 'u-em', name: 'Eva Manager' });
    expect(saved.noOpportunity.mentor?.at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/u);
    expect(Number.isNaN(Date.parse(saved.noOpportunity.mentor?.at))).toBe(false);
    expect('mentor' in initialAssessment.noOpportunity).toBe(false);
    expect(assessLib.getLevelAssessment).toHaveBeenCalledWith('dev', 'l2');
    expect(panel._busy).toBe(false);
  });

  it('al desmarcar la casilla quita la dimensión con setNoOpportunity(..., false) por _save y pasa { base: this._assessment }', async () => {
    auth.getCurrentUser.mockReturnValue({ uid: 'u-head', displayName: 'Hugo Head' });
    const initialAssessment = emptyAssessment({
      noOpportunity: {
        lead: { by: { uid: 'u-em', name: 'Eva Manager' }, at: '2026-10-01T08:00:00Z' },
        mentor: { by: { uid: 'u-head', name: 'Hugo Head' }, at: '2026-10-02T08:00:00Z' },
      },
    });
    const panel = makePanel({ _claims: [acceptedClaim('arch')], _assessment: initialAssessment });
    const saveSpy = vi.spyOn(panel, '_save');

    const controls = findNoOpportunityControls(parseLit(panel._renderProgress()));
    const leadCtrl = controls.find((c) => /Liderazgo|Lidera un proyecto/i.test(c.rowText));

    expect(typeof leadCtrl?.onChange).toBe('function');

    await leadCtrl.onChange({ target: { checked: false }, currentTarget: { checked: false } });
    await saveSpy.mock.results[0]?.value;

    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(assessLib.saveLevelAssessment).toHaveBeenCalledTimes(1);

    const [personId, levelId, saved, savedAuthor, options] = assessLib.saveLevelAssessment.mock.calls[0];
    expect(personId).toBe('dev');
    expect(levelId).toBe('l2');
    expect(savedAuthor).toEqual({ uid: 'u-head', name: 'Hugo Head' });
    expect(options).toEqual({ base: initialAssessment });
    expect(options?.base).toBe(initialAssessment);
    expect('lead' in saved.noOpportunity).toBe(false);
    expect(saved.noOpportunity).toEqual({ mentor: initialAssessment.noOpportunity.mentor });
    expect(initialAssessment.noOpportunity.lead).toEqual({ by: { uid: 'u-em', name: 'Eva Manager' }, at: '2026-10-01T08:00:00Z' });
  });

  it('si guardar la casilla falla, _save deja el error en _error y libera _busy', async () => {
    assessLib.saveLevelAssessment.mockRejectedValue(new Error('MARKER_SAVE_ERROR_HU32'));
    const panel = makePanel({ _claims: [acceptedClaim('arch')] });
    const saveSpy = vi.spyOn(panel, '_save');

    const controls = findNoOpportunityControls(parseLit(panel._renderProgress()));
    const mentorCtrl = controls.find((c) => /Mentor[ií]a|Mentoriza a una persona/i.test(c.rowText));

    expect(typeof mentorCtrl?.onChange).toBe('function');

    await mentorCtrl.onChange({ target: { checked: true }, currentTarget: { checked: true } });
    await saveSpy.mock.results[0]?.value;

    expect(panel._error).toBe('MARKER_SAVE_ERROR_HU32');
    expect(panel._busy).toBe(false);
  });

  it('marcar Sin oportunidad por ahora no cambia pct, earned ni readyToPromote', async () => {
    const claims = [acceptedClaim('tech'), acceptedClaim('mentor'), acceptedClaim('arch')];
    claimsLib.listClaims.mockResolvedValue(claims);

    let persisted = emptyAssessment();
    assessLib.saveLevelAssessment.mockImplementation(async (_personId, _levelId, nextAssessment) => {
      persisted = nextAssessment;
    });
    assessLib.getLevelAssessment.mockImplementation(async () => persisted);

    const panel = makePanel({ _claims: claims, _assessment: persisted });
    const saveSpy = vi.spyOn(panel, '_save');

    const beforeTree = parseLit(panel._renderProgress());
    const beforeProgress = progressSpy.levelProgressFor.mock.results.at(-1)?.value;
    const leadCtrl = findNoOpportunityControls(beforeTree).find((c) => /Liderazgo|Lidera un proyecto/i.test(c.rowText));

    expect(typeof leadCtrl?.onChange).toBe('function');

    await leadCtrl.onChange({ target: { checked: true }, currentTarget: { checked: true } });
    await saveSpy.mock.results[0]?.value;

    const afterTree = parseLit(panel._renderProgress());
    const afterProgress = progressSpy.levelProgressFor.mock.results.at(-1)?.value;
    const afterText = textContent(afterTree);

    expect(beforeProgress).toMatchObject({ earned: 7, total: 10, pct: 70, readyToPromote: false, noOpportunityMissing: [] });
    expect(afterProgress).toMatchObject({ earned: 7, total: 10, pct: 70, readyToPromote: false, noOpportunityMissing: ['lead'] });
    expect(afterProgress.pct).toBe(beforeProgress.pct);
    expect(afterProgress.earned).toBe(beforeProgress.earned);
    expect(afterProgress.readyToPromote).toBe(false);
    expect(afterText).toContain('70 %');
    expect(afterText).toContain('7 de 10');
    expect(afterText).not.toMatch(/toca plantear la subida/i);
  });

  it('_closeAssessment también pasa { base: this._assessment } a saveLevelAssessment', async () => {
    const baseAssessment = emptyAssessment({
      noOpportunity: { lead: { by: { uid: 'u-head', name: 'Hugo Head' }, at: '2026-10-01T08:00:00Z' } },
    });
    const panel = makePanel({
      _claims: [acceptedClaim('tech')],
      _assessment: baseAssessment,
    });

    await panel._closeAssessment();

    expect(assessLib.saveLevelAssessment).toHaveBeenCalledTimes(1);
    const [personId, levelId, closed, savedAuthor, options] = assessLib.saveLevelAssessment.mock.calls[0];
    expect(personId).toBe('dev');
    expect(levelId).toBe('l2');
    expect(closed.closures).toHaveLength(1);
    expect(closed.noOpportunity).toEqual(baseAssessment.noOpportunity);
    expect(savedAuthor).toEqual({ uid: 'u-em', name: 'Eva Manager' });
    expect(options).toEqual({ base: baseAssessment });
    expect(options?.base).toBe(baseAssessment);
  });
});
