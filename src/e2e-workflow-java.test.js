/**
 * Guard complementario del workflow E2E (HU-0027): fija Java 25 en
 * `actions/setup-java` y su comentario. No toca el test del tester
 * (`e2e-workflow.test.js`), que sigue siendo el contrato.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const WORKFLOW_PATH = join(process.cwd(), '.github/workflows/e2e.yml');

/** Bloque de texto desde los comentarios previos hasta el `with:` de setup-java. */
function setupJavaBlock(workflowText) {
  const lines = workflowText.split(/\r?\n/);
  const start = lines.findIndex((line) => line.includes('actions/setup-java@'));
  if (start < 0) return null;
  const end = lines.findIndex((line, index) => index > start && /^\s{6}- /.test(line));
  return lines.slice(Math.max(0, start - 3), end < 0 ? undefined : end).join('\n');
}

describe('workflow E2E: setup-java fija Java 25 (HU-0027)', () => {
  const block = setupJavaBlock(readFileSync(WORKFLOW_PATH, 'utf8'));

  it('localiza el paso actions/setup-java', () => {
    expect(block).not.toBeNull();
  });

  it('usa java-version 25 y no 21', () => {
    expect(block).toMatch(/java-version:\s*25\s*$/m);
    expect(block).not.toMatch(/java-version:\s*21\b/);
  });

  it('el comentario explica que la última firebase-tools exige Java 25', () => {
    expect(block).toMatch(/#.*firebase-tools.*Java 25/);
  });
});
