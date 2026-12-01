import { describe, expect, it } from 'vitest';
import { directoryFromPages, runNotionSync, notionDatabaseIdOf, nightlyNotionDatabaseId } from './notionSync.js';
import { notionPage, relationNames } from './notionPeople.fixtures.js';

/** Página con las propiedades que el módulo vendorizado no lee (Join Date). */
const page = (id, name, email, status = 'Active', joinDate = null, managerId = null) => {
  const p = notionPage(id, name, { email, department: 'Tech' }, status, managerId);
  p.properties['Join Date'] = { date: joinDate ? { start: joinDate } : null };
  return p;
};

/** Firestore en memoria: lo justo que usa runNotionSync. */
function fakeDb(collections) {
  const writes = [];
  let seq = 0;
  const docs = (name) => Object.entries(collections[name] ?? {}).map(([id, data]) => ({ id, data: () => data }));
  return {
    writes,
    collection: (name) => ({ get: async () => ({ docs: docs(name) }), doc: () => ({ id: `nuevo${++seq}` }) }),
    doc: (path) => ({ path }),
    batch: () => {
      const ops = [];
      return {
        set: (ref, data) => ops.push({ op: 'set', path: ref.path, data }),
        update: (ref, data) => ops.push({ op: 'update', path: ref.path, data }),
        commit: async () => { writes.push(...ops); },
      };
    },
  };
}
const fakeAuth = (emails) => ({ getUsers: async (ids) => ({ users: ids.filter((i) => emails[i.uid]).map((i) => ({ uid: i.uid, email: emails[i.uid] })) }) });
const fetchPages = (pages) => async () => pages;
const fetchNames = async () => relationNames();
const now = new Date('2026-10-03T08:00:00Z');

describe('notionDatabaseIdOf — la base de Notion es de cada instancia', () => {
  it('acepta el id con o sin guiones y lo devuelve sin ellos', () => {
    expect(notionDatabaseIdOf({ notionDatabaseId: 'aaaabbbb-cccc-dddd-eeee-ffffaaaabbbb' })).toBe('aaaabbbbccccddddeeeeffffaaaabbbb');
    expect(notionDatabaseIdOf({ notionDatabaseId: 'AAAABBBBCCCCDDDDEEEEFFFFAAAABBBB' })).toBe('aaaabbbbccccddddeeeeffffaaaabbbb');
  });

  it('sin id, o con algo que no es un id de Notion, falla en alto', () => {
    expect(() => notionDatabaseIdOf({})).toThrow('notionDatabaseId');
    expect(() => notionDatabaseIdOf({ notionDatabaseId: 'https://evil.example/x' })).toThrow('notionDatabaseId');
  });
});

describe('directoryFromPages', () => {
  it('añade al mapeo vendorizado el Status y la Join Date, y deja fuera a los Inactive', () => {
    const dir = directoryFromPages([page('a-1', 'Ana', 'ana@example.com', 'Active', '2024-01-15'), page('b-2', 'Baja', 'b@example.com', 'Inactive')], relationNames());
    expect(dir).toEqual([expect.objectContaining({ id: 'a1', name: 'Ana', status: 'Active', joinDate: '2024-01-15' })]);
  });

  it('añade Experience y Nickname, que complementan al nivel de carrera (RMR-TSK-0785)', () => {
    const p = page('a-1', 'Joaquín', 'j@example.com');
    p.properties.Experience = { select: { name: 'Senior' } };
    p.properties.Nickname = { rich_text: [{ plain_text: 'Ximo' }] };
    const [withBoth, without] = directoryFromPages([p, page('b-2', 'Bea', 'b@example.com')], relationNames());
    expect(withBoth).toMatchObject({ experience: 'Senior', nickname: 'Ximo' });
    expect(without).toMatchObject({ experience: null, nickname: null });
  });

  it('resuelve Department y Team como relation con el mapa de nombres (RMR-TSK-0543)', () => {
    const p = page('a-1', 'Ana', 'ana@example.com');
    p.properties.Department = { relation: [{ id: 'dd-01' }] };
    p.properties.Team = { relation: [{ id: 'tt-01' }] };
    const [ana] = directoryFromPages([p], new Map([['dd01', 'Tech'], ['tt01', 'IA']]));
    expect(ana).toMatchObject({ department: 'Tech', team: 'IA' });
  });
});

describe('runNotionSync', () => {
  const setup = () => fakeDb({
    people: { p1: { name: 'Ana', active: true, uid: 'u1' } },
    orgBranches: { engineering: { label: 'Tech' } },
  });

  it('en seco: informa y no toca /people, pero guarda el informe', async () => {
    const db = setup();
    const report = await runNotionSync({ db, auth: fakeAuth({ u1: 'ana@example.com' }), fetchNames: fetchNames, fetchPages: fetchPages([page('a-1', 'Ana Pérez', 'ana@example.com')]), apply: false, now });
    expect(report).toMatchObject({ at: '2026-10-03T08:00:00.000Z', applied: false, errors: [], counts: { updates: 1, creates: 0 } });
    expect(report.updates[0]).toEqual({
      personId: 'p1', name: 'Ana Pérez', fields: ['name', 'email', 'external', 'notion', 'orgBranch'],
      changes: expect.objectContaining({
        name: { from: 'Ana', to: 'Ana Pérez' }, external: { from: null, to: false }, orgBranch: { from: null, to: 'engineering' },
        // Primera vez enlazada: sus datos de Notion llegan, uno por fila.
        'notion.role': { from: null, to: 'Dev' }, 'notion.team': { from: null, to: 'Tech' },
      }),
    });
    expect(db.writes.map((w) => w.path)).toEqual(['config/notionSync']);
  });

  it('el bloque de Notion se informa dato a dato: un cambio solo ahí no queda invisible (RMR-TSK-0633)', async () => {
    const base = { name: 'Ana', email: 'ana@example.com', active: true, uid: 'u1', external: false, orgBranch: 'engineering', reportsToPersonId: null };
    const first = setup();
    await runNotionSync({ db: first, auth: fakeAuth({ u1: 'ana@example.com' }), fetchNames: fetchNames, fetchPages: fetchPages([page('a-1', 'Ana', 'ana@example.com')]), apply: true, now });
    const notion = first.writes.find((w) => w.path === 'people/p1').data.notion;
    const db = fakeDb({ people: { p1: { ...base, notion: { ...notion, role: 'Rol viejo' } } }, orgBranches: { engineering: { label: 'Tech' } } });
    const report = await runNotionSync({ db, auth: fakeAuth({ u1: 'ana@example.com' }), fetchNames: fetchNames, fetchPages: fetchPages([page('a-1', 'Ana', 'ana@example.com')]), apply: false, now });
    expect(report.updates[0].changes).toEqual({ 'notion.role': { from: 'Rol viejo', to: notion.role } });
  });

  it('aplicando: actualiza, crea y guarda el informe', async () => {
    const db = setup();
    const pages = [page('a-1', 'Ana Pérez', 'ana@example.com'), page('b-2', 'Bea Nueva', 'bea@example.com')];
    const report = await runNotionSync({ db, auth: fakeAuth({ u1: 'ana@example.com' }), fetchNames: fetchNames, fetchPages: fetchPages(pages), apply: true, now });
    expect(report.applied).toBe(true);
    expect(db.writes.map((w) => `${w.op} ${w.path}`)).toEqual(['update people/p1', 'set people/nuevo1', 'set config/notionSync']);
    expect(db.writes[1].data).toMatchObject({ name: 'Bea Nueva', pendingEmail: 'bea@example.com', startDate: '2026-10-03' });
  });

  it('con errores en el plan no escribe ninguna ficha aunque se pida aplicar', async () => {
    const db = setup();
    const pages = [page('a-1', 'Ana', 'ana@example.com'), page('b-2', 'Otra', 'ANA@example.com')];
    const report = await runNotionSync({ db, auth: fakeAuth({}), fetchNames: fetchNames, fetchPages: fetchPages(pages), apply: true, now });
    expect(report.applied).toBe(false);
    expect(report.errors).toEqual(['email repetido en Notion: ana@example.com']);
    expect(db.writes.map((w) => w.path)).toEqual(['config/notionSync']);
  });

  it('el informe dice quién la lanzó: a mano por defecto, o la pasada de cada noche (HU-0020)', async () => {
    const run = (trigger) => runNotionSync({ db: setup(), auth: fakeAuth({}), fetchNames, fetchPages: fetchPages([]), apply: false, now, trigger });
    expect((await run(undefined)).trigger).toBe('manual');
    expect((await run('nightly')).trigger).toBe('nightly');
  });
});

describe('nightlyNotionDatabaseId — la pasada de cada noche solo va donde manda Notion (HU-0020)', () => {
  it('una instancia sin Notion (la demo) no se sincroniza: null', () => {
    expect(nightlyNotionDatabaseId({})).toBeNull();
    expect(nightlyNotionDatabaseId(undefined)).toBeNull();
    expect(nightlyNotionDatabaseId({ notionSync: false, notionDatabaseId: 'aaaabbbbccccddddeeeeffffaaaabbbb' })).toBeNull();
  });

  it('con Notion conectado devuelve su base', () => {
    expect(nightlyNotionDatabaseId({ notionSync: true, notionDatabaseId: 'aaaabbbb-cccc-dddd-eeee-ffffaaaabbbb' })).toBe('aaaabbbbccccddddeeeeffffaaaabbbb');
  });

  it('conectada pero sin base falla en alto, no se salta la pasada en silencio', () => {
    expect(() => nightlyNotionDatabaseId({ notionSync: true })).toThrow('notionDatabaseId');
  });
});
