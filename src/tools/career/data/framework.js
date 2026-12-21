/**
 * Framework de carrera de MUESTRA (en código): el catálogo GLOBAL de la
 * organización. Un framework = una familia ('engineering') con cuatro catálogos
 * independientes: tracks (itinerarios), levels (niveles), disciplines
 * (disciplinas) y dimensions (ejes de evaluación). Todos los ids son strings
 * estables; el campo `order` (numérico) controla el orden de presentación.
 *
 * Estas funciones son PURAS (sin Firebase): normalizan el documento leído y lo
 * serializan para escribir, de modo que se pueden testear sin Firestore. La IO
 * vive en src/lib/careerFramework.js.
 *
 * @typedef {Object} Track          Itinerario de carrera
 * @property {string} id
 * @property {string} name
 * @property {number} order
 * @property {string} description
 *
 * @typedef {Object} Level          Nivel dentro de un track
 * @property {string} id
 * @property {string} code
 * @property {string} title
 * @property {string} trackId       id del Track al que pertenece
 * @property {number} order
 * @property {string} description
 * @property {string} typicalProfile
 * @property {string|null} branchesFrom  id del nivel del que ramifica, o null
 *
 * @typedef {Object} NamedItem      Disciplina o dimensión (misma forma)
 * @property {string} id
 * @property {string} name
 * @property {number} order
 * @property {string} description
 *
 * @typedef {Object} Expectation    Celda «meeting expectations» de la matriz Nivel × Dimensión
 * @property {string} levelId       id del Level
 * @property {string} dimensionId   id de la dimensión
 * @property {string} text          expectativa esperada en esa celda (no vacía)
 * @property {'achievement'|'sustained'} [kind]  tipo: logro (por defecto) o sostenida
 * @property {boolean} [needsOpportunity]        depende de tener oportunidad de demostrarla
 *
 * @typedef {Object} Addendum      Foco de una dimensión dentro de una disciplina (sección 10)
 * @property {string} disciplineId  id de la disciplina
 * @property {string} dimensionId   id de la dimensión
 * @property {string} text          matiz/foco de esa dimensión en la disciplina (no vacío)
 *
 * @typedef {Object} CareerFramework
 * @property {string} id
 * @property {string} name
 * @property {Track[]} tracks
 * @property {Level[]} levels
 * @property {NamedItem[]} disciplines
 * @property {NamedItem[]} dimensions
 * @property {Expectation[]} expectations  matriz de expectativas Nivel × Dimensión (solo celdas con texto)
 * @property {Addendum[]} addendums        addendums por disciplina Disciplina × Dimensión (solo con texto)
 */

/**
 * Semilla/fallback del framework: el catálogo Engineering en código. Se usa
 * cuando todavía no existe el documento /careerFramework/engineering.
 * @type {CareerFramework}
 */
import { EXPECTATIONS, ADDENDUMS } from './frameworkContent.js';

export const ENGINEERING_FRAMEWORK = {
  id: 'engineering',
  name: 'Engineering',
  tracks: [
    { id: 'ic', name: 'Individual Contributor (IC)', order: 1, description: 'Ingeniero cuyo principal output es el trabajo técnico.' },
    { id: 'tl', name: 'Tech Lead / Architect', order: 2, description: 'Liderazgo técnico de un equipo o dominio, sin gestión de personas.' },
    // Vía de gestión (RMR-TSK-0767): «-M» y no «-EM», porque un Head o el CTO
    // no son Engineering Managers. La banda la da el número, como en las bandas.
    { id: 'em', name: 'Management', order: 3, description: 'Gestión de personas y equipos: de Engineering Manager a CTO. El EM y el Head no compiten, se complementan: el EM se centra en las personas, con apoyo técnico; el Head, en lo técnico, con apoyo a las personas.' },
  ],
  levels: [
    { id: 'l1', code: 'L1', title: 'Engineer', trackId: 'ic', order: 1, description: 'Trabaja de forma independiente en features bien definidas dentro de un código establecido.', typicalProfile: '2–5 años', branchesFrom: null },
    { id: 'l2', code: 'L2', title: 'Senior Engineer', trackId: 'ic', order: 2, description: 'Dueño principal de features y decisiones técnicas no triviales en su área; mejora al equipo. Nivel destino más importante.', typicalProfile: '5+ años', branchesFrom: null },
    { id: 'l3', code: 'L3', title: 'Senior Engineer II', trackId: 'ic', order: 3, description: 'Mejora consistentemente el trabajo de quienes le rodean; su criterio técnico moldea cómo construye el equipo.', typicalProfile: '6+ años', branchesFrom: null },
    { id: 'l4', code: 'L4', title: 'Staff Engineer', trackId: 'ic', order: 4, description: 'Impacto más allá de su equipo; multiplicador de la calidad y dirección de la organización.', typicalProfile: '7+ años', branchesFrom: null },
    { id: 'l5', code: 'L5', title: 'Principal Engineer', trackId: 'ic', order: 5, description: 'Una de las voces técnicas más senior de la empresa; su influencia va más allá de su disciplina.', typicalProfile: '10+ años', branchesFrom: null },
    { id: 'l3tl', code: 'L3-TL', title: 'Tech Lead', trackId: 'tl', order: 3, description: 'Liderazgo técnico de un equipo: calidad y arquitectura del trabajo del equipo, design reviews y desarrollo de los ingenieros. No es people manager.', typicalProfile: '', branchesFrom: 'l3' },
    { id: 'l4tl', code: 'L4-TL', title: 'Architect', trackId: 'tl', order: 4, description: 'Dirección técnica a largo plazo de un dominio; define principios y estándares de arquitectura.', typicalProfile: '', branchesFrom: 'l3' },
    { id: 'l3em', code: 'L3-M', title: 'Engineering Manager', trackId: 'em', order: 3, description: 'Responsable de las personas de un equipo (4–8): crecimiento, desempeño, contratación y dinámica. Se centra en las personas y aporta apoyo técnico; lo técnico lo lleva el Head.', typicalProfile: '', branchesFrom: 'l3' },
    { id: 'l4em', code: 'L4-M', title: 'Manager', trackId: 'em', order: 4, description: 'Lleva varios equipos o un área (EM senior o Head de área): salud organizativa, desarrollo de managers y resultados del área. El EM se centra en las personas y el Head en lo técnico: se complementan, cada uno con apoyo en lo del otro.', typicalProfile: '', branchesFrom: null },
    { id: 'l5tl', code: 'L5-TL', title: 'Distinguished Architect', trackId: 'tl', order: 5, description: 'Autoridad técnica de referencia en varios dominios: define la arquitectura y los principios que adopta toda la ingeniería e influye más allá de ella. Equivalente en la vía técnica a un Principal Engineer.', typicalProfile: '', branchesFrom: null },
    { id: 'l5em', code: 'L5-M', title: 'Head of Engineering', trackId: 'em', order: 5, description: 'Dirige la ingeniería: desarrolla a los managers, alinea la ejecución con la estrategia y responde de los resultados técnicos, con apoyo a las personas, que cuidan los EMs.', typicalProfile: '', branchesFrom: null },
    { id: 'l6em', code: 'L6-M', title: 'CTO', trackId: 'em', order: 6, description: 'Dirección de la tecnología de la compañía. Fuera de las bandas salariales, que acaban en L5.', typicalProfile: '', branchesFrom: null },
  ],
  disciplines: [
    { id: 'backend', name: 'Backend', order: 1, description: 'Diseño de APIs, modelado de datos, sistemas distribuidos, observabilidad, fiabilidad y seguridad.' },
    { id: 'infra', name: 'Infra / Platform', order: 2, description: 'Cloud, IaC, CI/CD, contenedores/orquestación, FinOps, respuesta a incidentes y mentalidad de plataforma.' },
    { id: 'web', name: 'Web / Frontend', order: 3, description: 'Arquitectura frontend, rendimiento (Core Web Vitals), accesibilidad, compatibilidad y design systems.' },
    { id: 'data', name: 'Data / ML', order: 4, description: 'Pipelines de datos, modelado, experimentación, productivización de ML y calidad de datos.' },
    { id: 'mobile', name: 'Mobile', order: 5, description: 'Sigue el framework específico de Mobile; añade concerns móviles (cross-platform, releases, rendimiento).' },
  ],
  dimensions: [
    { id: 'tech', name: 'Technical Excellence', order: 1, description: 'Calidad de código, diseño de sistemas, profundidad técnica y craft de ingeniería.' },
    { id: 'reliability', name: 'Reliability & Performance', order: 2, description: 'Fiabilidad, rendimiento, eficiencia y calidad operativa.' },
    { id: 'product', name: 'Product & Business Thinking', order: 3, description: 'Entender usuarios, resultados y el porqué del trabajo.' },
    { id: 'execution', name: 'Execution & Delivery', order: 4, description: 'Fiabilidad, ownership y capacidad de sacar las cosas adelante.' },
    { id: 'leadership', name: 'Leadership & Collaboration', order: 5, description: 'Mentoría, comunicación y hacer mejor al equipo que te rodea.' },
    { id: 'culture', name: 'Cultural Contribution', order: 6, description: 'Cómo contribuyes a la cultura (honestidad, ownership, respeto, cuidar el listón del equipo).' },
    { id: 'orchestration', name: 'Orquestación y juicio', order: 7, description: 'Dirigir agentes de IA con criterio: dar contexto, descomponer y delegar, verificar y desconfiar del output, detectar el error sutil, decidir con información incompleta y proteger la atención. El cuello de botella se desplaza de escribir código a juzgar y orquestar.' },
  ],
  // Matriz de expectativas (Nivel × Dimensión) y addendums por disciplina:
  // contenido del documento de carrera de TRIBBU (ver frameworkContent.js).
  expectations: EXPECTATIONS,
  addendums: ADDENDUMS,
};

/**
 * Semilla/fallback: copia profunda del framework Engineering en código. Se usa
 * cuando todavía no existe el documento /careerFramework/engineering.
 * @returns {CareerFramework}
 */
export function seedFramework() {
  return structuredClone(ENGINEERING_FRAMEWORK);
}

/** @param {unknown} value @param {number} fallback @returns {number} */
function toFiniteNumber(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** Comparador estable por el campo `order`. @param {{order:number}} a @param {{order:number}} b */
function byOrder(a, b) {
  return a.order - b.order;
}

/**
 * Normaliza un item con nombre (track/disciplina/dimensión: misma forma).
 * @param {Record<string, unknown>} item
 * @returns {NamedItem}
 */
function normalizeNamed(item) {
  return {
    id: String(item?.id ?? '').trim(),
    name: String(item?.name ?? '').trim(),
    order: toFiniteNumber(item?.order, 0),
    description: String(item?.description ?? '').trim(),
  };
}

/**
 * Normaliza un nivel crudo del documento.
 * @param {Record<string, unknown>} level
 * @returns {Level}
 */
function normalizeLevel(level) {
  const branchesFrom = String(level?.branchesFrom ?? '').trim();
  return {
    id: String(level?.id ?? '').trim(),
    code: String(level?.code ?? '').trim(),
    title: String(level?.title ?? '').trim(),
    trackId: String(level?.trackId ?? '').trim(),
    order: toFiniteNumber(level?.order, 0),
    description: String(level?.description ?? '').trim(),
    typicalProfile: String(level?.typicalProfile ?? '').trim(),
    branchesFrom: branchesFrom || null,
  };
}

/**
 * Normaliza una celda de la matriz de expectativas (Nivel × Dimensión).
 * @param {Record<string, unknown>} item
 * @returns {Expectation}
 */
function normalizeExpectation(item) {
  return {
    levelId: String(item?.levelId ?? '').trim(),
    dimensionId: String(item?.dimensionId ?? '').trim(),
    text: String(item?.text ?? '').trim(),
    weight: expectationWeight(item),
    core: item?.core === true,
    kind: expectationKind(item),
    needsOpportunity: needsOpportunity(item),
  };
}

/**
 * Tipo de una expectativa: 'sustained' (se mantiene en el tiempo) o
 * 'achievement' (un logro). Sin tipo, o con uno desconocido, es logro.
 * @param {{ kind?: unknown }|null|undefined} expectation
 * @returns {'achievement'|'sustained'}
 */
export function expectationKind(expectation) {
  return expectation?.kind === 'sustained' ? 'sustained' : 'achievement';
}

/**
 * ¿Depende de que la persona tenga oportunidad de demostrarla? Solo si está
 * marcado a `true` de forma explícita.
 * @param {{ needsOpportunity?: unknown }|null|undefined} expectation
 * @returns {boolean}
 */
export function needsOpportunity(expectation) {
  return expectation?.needsOpportunity === true;
}

/**
 * Peso de una expectativa dentro de su nivel: entero de 1 para arriba. Lo fija
 * el framework y NO se negocia al valorar — lo que se discute es si está
 * cubierta, nunca cuánto vale. Sin peso escrito vale 1, y un peso inválido
 * también: antes eso que inventar una ponderación que nadie ha decidido.
 * @param {{ weight?: unknown }|null|undefined} expectation
 * @returns {number}
 */
export function expectationWeight(expectation) {
  const raw = expectation?.weight;
  return Number.isInteger(raw) && raw >= 1 ? raw : 1;
}

/**
 * Normaliza un addendum (Disciplina × Dimensión).
 * @param {Record<string, unknown>} item
 * @returns {Addendum}
 */
function normalizeAddendum(item) {
  return {
    disciplineId: String(item?.disciplineId ?? '').trim(),
    dimensionId: String(item?.dimensionId ?? '').trim(),
    text: String(item?.text ?? '').trim(),
  };
}

/**
 * Reconstruye un CareerFramework completo a partir del documento de Firestore.
 * Si no hay datos (documento inexistente) devuelve la semilla en código. Cada
 * catálogo se ordena por su campo `order`. Expectations y addendums descartan
 * las celdas incompletas (sin ids o con texto vacío tras trim).
 * @param {Record<string, unknown>|null|undefined} data  data() del documento
 * @returns {CareerFramework}
 */
export function normalizeFramework(data) {
  if (!data) return seedFramework();
  /** @param {unknown} arr @returns {NamedItem[]} */
  const named = (arr) => (Array.isArray(arr) ? arr.map(normalizeNamed).filter((x) => x.id).toSorted(byOrder) : []);
  return {
    id: 'engineering',
    name: String(data.name ?? '').trim() || ENGINEERING_FRAMEWORK.name,
    tracks: named(data.tracks),
    levels: Array.isArray(data.levels) ? data.levels.map(normalizeLevel).filter((l) => l.id).toSorted(byOrder) : [],
    disciplines: named(data.disciplines),
    dimensions: named(data.dimensions),
    expectations: Array.isArray(data.expectations)
      ? data.expectations.map(normalizeExpectation).filter((e) => e.levelId && e.dimensionId && e.text)
      : [],
    addendums: Array.isArray(data.addendums)
      ? data.addendums.map(normalizeAddendum).filter((a) => a.disciplineId && a.dimensionId && a.text)
      : [],
  };
}

/**
 * Serializa un CareerFramework a un objeto plano apto para Firestore (sin
 * `undefined`, que Firestore rechaza; `branchesFrom` es null cuando no ramifica).
 * No incluye `id` (es el id del documento).
 * @param {CareerFramework} fw
 * @returns {{ name: string, tracks: NamedItem[], levels: Level[], disciplines: NamedItem[], dimensions: NamedItem[], expectations: Expectation[], addendums: Addendum[] }}
 */
export function serializeFramework(fw) {
  /** @param {NamedItem[]|undefined} arr @returns {NamedItem[]} */
  const named = (arr) => (arr ?? []).map((x) => ({
    id: String(x.id ?? '').trim(),
    name: String(x.name ?? '').trim(),
    order: toFiniteNumber(x.order, 0),
    description: String(x.description ?? '').trim(),
  })).filter((x) => x.id);
  const levels = (fw?.levels ?? []).map((l) => {
    const branchesFrom = String(l.branchesFrom ?? '').trim();
    return {
      id: String(l.id ?? '').trim(),
      code: String(l.code ?? '').trim(),
      title: String(l.title ?? '').trim(),
      trackId: String(l.trackId ?? '').trim(),
      order: toFiniteNumber(l.order, 0),
      description: String(l.description ?? '').trim(),
      typicalProfile: String(l.typicalProfile ?? '').trim(),
      branchesFrom: branchesFrom || null,
    };
  }).filter((l) => l.id);
  const expectations = (fw?.expectations ?? []).map((e) => ({
    levelId: String(e.levelId ?? '').trim(),
    dimensionId: String(e.dimensionId ?? '').trim(),
    text: String(e.text ?? '').trim(),
    weight: expectationWeight(e),
    core: e.core === true,
    kind: expectationKind(e),
    needsOpportunity: needsOpportunity(e),
  })).filter((e) => e.levelId && e.dimensionId && e.text);
  const addendums = (fw?.addendums ?? []).map((a) => ({
    disciplineId: String(a.disciplineId ?? '').trim(),
    dimensionId: String(a.dimensionId ?? '').trim(),
    text: String(a.text ?? '').trim(),
  })).filter((a) => a.disciplineId && a.dimensionId && a.text);
  return {
    name: String(fw?.name ?? '').trim() || ENGINEERING_FRAMEWORK.name,
    tracks: named(fw?.tracks),
    levels,
    disciplines: named(fw?.disciplines),
    dimensions: named(fw?.dimensions),
    expectations,
    addendums,
  };
}

/**
 * Compone el título visible de una persona a partir del framework: el título del
 * nivel seguido de sus disciplinas separadas por coma. Función PURA (sin Firebase),
 * para usarla en la tabla/ficha de personas sin acoplar a Firestore.
 *
 * Las disciplinas se muestran en el orden del framework (por `order`), no en el de
 * selección, para que el título sea determinista. Ids desconocidos se ignoran.
 *
 *  - nivel + disciplinas → "Senior Engineer II · Backend, Web"
 *  - solo nivel          → "Senior Engineer II"
 *  - solo disciplinas    → "Backend, Web"
 *  - nada / ids inválidos → ""
 *
 * @param {CareerFramework|null|undefined} framework
 * @param {string|null|undefined} levelId          id del nivel del framework
 * @param {string[]|null|undefined} disciplineIds   ids de disciplina del framework
 * @returns {string}
 */
export function composeTitle(framework, levelId, disciplineIds) {
  const levels = framework?.levels ?? [];
  const disciplines = framework?.disciplines ?? [];
  const level = levelId ? levels.find((l) => l.id === levelId) : null;
  const levelTitle = String(level?.title ?? '').trim();
  const ids = Array.isArray(disciplineIds) ? disciplineIds : [];
  const names = disciplines
    .filter((d) => ids.includes(d.id))
    .map((d) => String(d.name ?? '').trim())
    .filter(Boolean);
  const disciplinesText = names.join(', ');
  if (levelTitle && disciplinesText) return `${levelTitle} · ${disciplinesText}`;
  return levelTitle || disciplinesText;
}

/**
 * Expectativa de un nivel para una dimensión concreta.
 * @typedef {Object} LevelExpectation
 * @property {{ id: string, name: string, order: number }} dimension  dimensión (subconjunto)
 * @property {string} text  expectativa del nivel en esa dimensión ('' si no está definida)
 *
 * Addendum «resuelto» (con disciplina y dimensión ya expandidas a nombre).
 * @typedef {Object} ResolvedAddendum
 * @property {{ id: string, name: string }} discipline
 * @property {{ id: string, name: string }} dimension
 * @property {string} text
 *
 * Nivel al que aspirar desde el nivel actual (subconjunto de {@link Level}).
 * @typedef {Object} AspirationalLevel
 * @property {string} id
 * @property {string} code
 * @property {string} title
 * @property {string} trackId
 * @property {string} description
 * @property {string} typicalProfile
 */

/**
 * Devuelve el objeto nivel del framework por su id, o null si no existe. Función
 * PURA (sin Firebase).
 * @param {CareerFramework|null|undefined} framework
 * @param {string|null|undefined} levelId
 * @returns {Level|null}
 */
export function getLevel(framework, levelId) {
  if (!levelId) return null;
  const levels = framework?.levels ?? [];
  return levels.find((l) => l.id === levelId) ?? null;
}

/**
 * Expectativas de un nivel, UNA por cada dimensión existente (ordenadas por
 * `dimension.order`). Une la matriz de expectations con el catálogo de
 * dimensions: si no hay texto para una dimensión, `text` es ''. Función PURA.
 * @param {CareerFramework|null|undefined} framework
 * @param {string|null|undefined} levelId
 * @returns {LevelExpectation[]}
 */
export function expectationsForLevel(framework, levelId) {
  const dimensions = (framework?.dimensions ?? []).toSorted(byOrder);
  const expectations = framework?.expectations ?? [];
  return dimensions.map((dim) => {
    const cell = levelId
      ? expectations.find((e) => e.levelId === levelId && e.dimensionId === dim.id)
      : null;
    return {
      dimension: { id: dim.id, name: dim.name, order: dim.order },
      text: String(cell?.text ?? '').trim(),
    };
  });
}

/**
 * Addendums (sección 10) de las disciplinas indicadas que tengan texto, con
 * disciplina y dimensión ya resueltas a {id,name}. Ordenados por
 * `discipline.order` y luego `dimension.order`. Función PURA.
 * @param {CareerFramework|null|undefined} framework
 * @param {string[]|null|undefined} disciplineIds
 * @returns {ResolvedAddendum[]}
 */
export function addendumsForDisciplines(framework, disciplineIds) {
  const ids = Array.isArray(disciplineIds) ? disciplineIds : [];
  if (ids.length === 0) return [];
  const byId = (arr) => new Map((arr ?? []).map((x) => [x.id, x]));
  const disciplines = byId(framework?.disciplines);
  const dimensions = byId(framework?.dimensions);
  return (framework?.addendums ?? [])
    .map((a) => ({
      discipline: disciplines.get(a.disciplineId),
      dimension: dimensions.get(a.dimensionId),
      text: String(a.text ?? '').trim(),
    }))
    .filter((r) => r.text && r.discipline && r.dimension && ids.includes(r.discipline.id))
    .toSorted((a, b) => a.discipline.order - b.discipline.order || a.dimension.order - b.dimension.order)
    .map((r) => ({
      discipline: { id: r.discipline.id, name: r.discipline.name },
      dimension: { id: r.dimension.id, name: r.dimension.name },
      text: r.text,
    }));
}

/**
 * Niveles «a los que aspirar» desde el nivel actual. Modelo de doble escalera:
 * combina, sin duplicados,
 *  (a) PROGRESIÓN: subir en el propio track (niveles con `order` mayor), y
 *  (b) LATERAL POR NIVEL: pivotar al rol equivalente de OTRO track al MISMO
 *      `order` (p. ej. Staff L4 → Architect L4-TL / Senior EM L4-EM), y
 *  (c) ARISTAS EXPLÍCITAS: niveles cuyo `branchesFrom` apunta al actual
 *      (retrocompatibilidad; permite bifurcaciones fuera de la equivalencia).
 * Devuelve primero la progresión (por `order`), luego los laterales (por `order`)
 * y por último las ramas explícitas. Función PURA.
 * @param {CareerFramework|null|undefined} framework
 * @param {string|null|undefined} levelId
 * @returns {AspirationalLevel[]}
 */
export function aspirationalLevels(framework, levelId) {
  const current = getLevel(framework, levelId);
  if (!current) return [];
  const levels = framework?.levels ?? [];
  const sameTrack = levels
    .filter((l) => l.trackId === current.trackId && l.order > current.order)
    .toSorted(byOrder);
  const seen = new Set([current.id, ...sameTrack.map((l) => l.id)]);
  const lateral = levels
    .filter((l) => l.trackId !== current.trackId && l.order === current.order && !seen.has(l.id))
    .toSorted(byOrder);
  for (const l of lateral) seen.add(l.id);
  const branches = levels
    .filter((l) => l.branchesFrom === current.id && !seen.has(l.id))
    .toSorted(byOrder);
  return [...sameTrack, ...lateral, ...branches].map((l) => ({
    id: l.id,
    code: l.code,
    title: l.title,
    trackId: l.trackId,
    description: l.description,
    typicalProfile: l.typicalProfile,
  }));
}

/**
 * La ESCALERA completa: cada track con sus niveles en orden y las expectativas
 * de cada uno ya resueltas por dimensión (RMR-TSK-0471).
 *
 * Hasta ahora esta información solo se veía en el editor del panel (superadmin)
 * o, en «Mi carrera», el nivel propio y el objetivo declarado. Para decidir a
 * qué aspirar hace falta ver el recorrido entero, no solo el peldaño de al lado.
 *
 * Un track sin niveles NO se lista: una columna vacía no informa de nada, y el
 * framework se configura por partes. Función PURA.
 *
 * @param {CareerFramework|null|undefined} framework
 * @returns {Array<{ track: { id: string, name: string, description: string },
 *   levels: Array<{ id: string, code: string, title: string, description: string,
 *     typicalProfile: string, expectations: LevelExpectation[] }> }>}
 */
export function careerLadder(framework) {
  const levels = (framework?.levels ?? []).toSorted(byOrder);
  return (framework?.tracks ?? [])
    .toSorted(byOrder)
    .map((track) => ({
      track: { id: track.id, name: track.name, description: track.description ?? '' },
      levels: levels
        .filter((l) => l.trackId === track.id)
        .map((l) => ({
          id: l.id,
          code: l.code,
          title: l.title,
          description: l.description ?? '',
          typicalProfile: l.typicalProfile ?? '',
          // Solo las dimensiones con texto: una expectativa vacía es una fila
          // que ocupa sitio y no dice nada.
          expectations: expectationsForLevel(framework, l.id).filter((e) => e.text),
        })),
    }))
    .filter((row) => row.levels.length > 0);
}
