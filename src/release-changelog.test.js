/**
 * Contrato de release de la versión minor 1.271.0 (HU-0035):
 * - `package.json` sube a la siguiente minor desde `1.270.0` (`1.271.0` o
 *   posterior en futuras releases).
 * - La primera entrada de `CHANGELOG.md` coincide con `package.json` en formato
 *   Keep a Changelog (`## [X.Y.Z] - YYYY-MM-DD`).
 * - La entrada `1.271.0` va inmediatamente sobre `1.270.0` y resume los cambios
 *   de carrera de HU-0022 a HU-0034: expectativas de logro y sostenidas (dos
 *   cierres/valoraciones seguidas), marca «sin oportunidad» y su visibilidad en
 *   el O2O.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const PACKAGE_PATH = join(ROOT, 'package.json');
const CHANGELOG_PATH = join(ROOT, 'CHANGELOG.md');

const TARGET_VERSION = '1.271.0';
const PREVIOUS_VERSION = '1.270.0';
const TARGET_SEMVER = { major: 1, minor: 271, patch: 0 };

const KEEP_A_CHANGELOG_SECTIONS = new Set([
  'Añadido',
  'Cambiado',
  'Obsoleto',
  'Eliminado',
  'Quitado',
  'Arreglado',
  'Corregido',
  'Seguridad',
]);

/** Parsea una versión SemVer estricta `X.Y.Z`. */
function parseSemver(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(version ?? '').trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

/** Compara dos tuplas SemVer; negativo si a < b, 0 si iguales, positivo si a > b. */
function compareSemver(a, b) {
  if (!a || !b) return Number.NaN;
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  return a.patch - b.patch;
}

/** Comprueba que una fecha `YYYY-MM-DD` existe realmente en el calendario. */
function isValidIsoDate(raw) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw ?? '');
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/** Extrae todas las entradas `## [version] - YYYY-MM-DD` de CHANGELOG.md en orden. */
function parseChangelogEntries(markdown) {
  const headingPattern = /^## \[([^\]]+)\] - (\d{4}-\d{2}-\d{2})\s*$/gm;
  const matches = [...markdown.matchAll(headingPattern)];
  return matches.map((match, index) => {
    const start = match.index + match[0].length;
    const end = index + 1 < matches.length ? matches[index + 1].index : markdown.length;
    return {
      version: match[1].trim(),
      date: match[2].trim(),
      body: markdown.slice(start, end).trim(),
    };
  });
}

/** Subsecciones `### ...` declaradas dentro del cuerpo de una entrada. */
function sectionHeadingsOf(body) {
  return [...(body ?? '').matchAll(/^### (.+?)\s*$/gm)].map((match) => match[1].trim());
}

/** Elementos de lista (`- ...`) presentes en el cuerpo de una entrada. */
function bulletItemsOf(body) {
  const items = [];
  for (const line of (body ?? '').split(/\r?\n/)) {
    if (/^- \S/.test(line)) {
      items.push(line.slice(2).trim());
    } else if (items.length > 0 && /^ {2}\S/.test(line)) {
      items[items.length - 1] = `${items.at(-1)} ${line.trim()}`;
    }
  }
  return items;
}

describe('release 1.271.0 y CHANGELOG de carrera (HU-0035)', () => {
  const pkg = JSON.parse(readFileSync(PACKAGE_PATH, 'utf8'));
  const pkgSemver = parseSemver(pkg.version);
  const changelog = readFileSync(CHANGELOG_PATH, 'utf8');
  const entries = parseChangelogEntries(changelog);
  const firstEntry = entries[0];
  const firstSemver = parseSemver(firstEntry?.version);
  const targetMatches = entries.filter((entry) => entry.version === TARGET_VERSION);
  const targetIndex = entries.findIndex((entry) => entry.version === TARGET_VERSION);
  const previousIndex = entries.findIndex((entry) => entry.version === PREVIOUS_VERSION);
  const targetEntry = targetIndex >= 0 ? entries[targetIndex] : null;
  const previousEntry = previousIndex >= 0 ? entries[previousIndex] : null;

  it('package.json sube a la siguiente minor (1.271.0 o superior)', () => {
    expect(pkgSemver).not.toBeNull();
    expect(compareSemver(pkgSemver, TARGET_SEMVER)).toBeGreaterThanOrEqual(0);
  });

  it('la primera entrada de CHANGELOG.md coincide con package.json con fecha ISO válida', () => {
    expect(firstEntry).toBeDefined();
    expect(firstEntry?.version).toBe(pkg.version);
    expect(isValidIsoDate(firstEntry?.date)).toBe(true);
    expect(firstSemver).not.toBeNull();
    expect(compareSemver(firstSemver, TARGET_SEMVER)).toBeGreaterThanOrEqual(0);
  });

  it('CHANGELOG.md contiene una única entrada 1.271.0 justo sobre 1.270.0 en formato Keep a Changelog', () => {
    expect(targetMatches).toHaveLength(1);
    expect(targetIndex).toBeGreaterThanOrEqual(0);
    expect(previousIndex).toBe(targetIndex + 1);
    expect(isValidIsoDate(targetEntry?.date)).toBe(true);
    expect(targetEntry && previousEntry && targetEntry.date >= previousEntry.date).toBe(true);

    const sections = sectionHeadingsOf(targetEntry?.body);
    const bullets = bulletItemsOf(targetEntry?.body);
    expect(sections.length).toBeGreaterThan(0);
    expect(sections.every((section) => KEEP_A_CHANGELOG_SECTIONS.has(section))).toBe(true);
    expect(bullets.length).toBeGreaterThan(0);
  });

  it('la entrada 1.271.0 documenta expectativas de logro, sostenidas y el requisito de dos cierres seguidos', () => {
    expect(targetEntry).not.toBeNull();
    const body = targetEntry?.body ?? '';
    expect(body).toMatch(/\bcarrera\b|\bexpectativas?\b/i);
    expect(body).toMatch(/\blogros?\b/i);
    expect(body).toMatch(/\bsostenid[ao]s?\b/i);
    expect(body).toMatch(/\b(?:dos|2)\s+(?:cierres?|valoraciones?(?:\s+cerradas?)?)\b/i);
  });

  it('la entrada 1.271.0 documenta la marca «sin oportunidad» y su reflejo en el O2O', () => {
    expect(targetEntry).not.toBeNull();
    const body = targetEntry?.body ?? '';
    expect(body).toMatch(/\bsin\s+oportunidad\b/i);
    expect(body).toMatch(/\bo2o\b/i);
  });
});
