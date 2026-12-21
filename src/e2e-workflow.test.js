/**
 * Guard del workflow E2E (HU-0027): la última `firebase-tools` exige Java 25
 * para levantar los emuladores de Firebase (Firestore/Functions sobre la JVM).
 *
 * Con Java 21 el job `e2e` falla antes de lanzar Playwright al comprobar la
 * versión de Java en `emulators:exec`. Este test fija la versión en el paso
 * `actions/setup-java`, su comentario explicativo y que corra antes de los
 * emuladores.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const WORKFLOW_PATH = join(process.cwd(), '.github/workflows/e2e.yml');

/** Número de espacios de sangría al inicio de una línea. */
function indentOf(line) {
  return line.length - line.trimStart().length;
}

/** Quita comillas simples o dobles envolventes de un escalar YAML. */
function unquote(raw) {
  const trimmed = raw.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith("'") && trimmed.endsWith("'")) ||
      (trimmed.startsWith('"') && trimmed.endsWith('"')))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * Extrae los pasos de un job en un workflow de GitHub Actions, junto con los
 * comentarios que los preceden y los comentarios internos de cada paso.
 *
 * @param {string} workflowText
 * @param {string} jobName
 * @returns {Array<{ leadingComments: string[], innerComments: string[], lines: string[] }>}
 */
function parseJobSteps(workflowText, jobName) {
  const lines = workflowText.split(/\r?\n/);

  const jobsIndex = lines.findIndex((line) => /^jobs:\s*(?:#.*)?$/.test(line));
  if (jobsIndex < 0) return [];

  const jobPattern = new RegExp(`^(\\s+)${jobName}:\\s*(?:#.*)?$`);
  let jobIndex = -1;
  let jobIndent = -1;
  for (let i = jobsIndex + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    if (indentOf(line) === 0) break;
    const match = jobPattern.exec(line);
    if (match) {
      jobIndex = i;
      jobIndent = match[1].length;
      break;
    }
  }
  if (jobIndex < 0) return [];

  let stepsIndex = -1;
  let stepsIndent = -1;
  for (let i = jobIndex + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    const indent = indentOf(line);
    if (indent <= jobIndent) break;
    if (/^\s+steps:\s*(?:#.*)?$/.test(line)) {
      stepsIndex = i;
      stepsIndent = indent;
      break;
    }
  }
  if (stepsIndex < 0) return [];

  const steps = [];
  let stepIndent = -1;
  let pendingComments = [];
  let currentStep = null;

  for (let i = stepsIndex + 1; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    if (trimmed === '') continue;

    const indent = indentOf(line);
    if (indent <= stepsIndent && !trimmed.startsWith('#')) break;

    if (stepIndent < 0 && trimmed.startsWith('- ')) {
      stepIndent = indent;
    }

    if (trimmed.startsWith('#')) {
      const comment = trimmed.slice(1).trim();
      if (stepIndent < 0 || indent <= stepIndent) {
        pendingComments.push(comment);
      } else if (currentStep) {
        currentStep.innerComments.push(comment);
      }
      continue;
    }

    if (indent === stepIndent && trimmed.startsWith('- ')) {
      currentStep = {
        leadingComments: pendingComments,
        innerComments: [],
        lines: [`${' '.repeat(stepIndent + 2)}${trimmed.slice(2)}`],
      };
      pendingComments = [];
      steps.push(currentStep);
    } else if (currentStep) {
      currentStep.lines.push(line);
    }
  }

  return steps;
}

/** Valor de `uses:` en un paso, sin comentario final. */
function stepUses(step) {
  for (const line of step.lines) {
    const match = /^\s*uses:\s*([^\s#]+)/.exec(line);
    if (match) return match[1];
  }
  return null;
}

/** Valor escalar de una clave dentro del bloque `with:` de un paso. */
function stepWithValue(step, key) {
  const withIndex = step.lines.findIndex((line) => /^\s*with:\s*(?:#.*)?$/.test(line));
  if (withIndex < 0) return null;

  const withIndent = indentOf(step.lines[withIndex]);
  const keyPattern = new RegExp(`^\\s*${key}:\\s*([^#\\n]+)`);

  for (let i = withIndex + 1; i < step.lines.length; i += 1) {
    const line = step.lines[i];
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    if (indentOf(line) <= withIndent) break;
    const match = keyPattern.exec(line);
    if (match) return unquote(match[1]);
  }
  return null;
}

/** Comentario inline de una clave dentro de `with:`, si existe. */
function stepWithInlineComment(step, key) {
  const keyPattern = new RegExp(`^\\s*${key}:[^#]*#(.*)$`);
  for (const line of step.lines) {
    const match = keyPattern.exec(line);
    if (match) return match[1].trim();
  }
  return '';
}

/** Comando `run:` completo de un paso. */
function stepRun(step) {
  const runIndex = step.lines.findIndex((line) => /^\s*run:\s*/.test(line));
  if (runIndex < 0) return null;

  const runLine = step.lines[runIndex];
  const runIndent = indentOf(runLine);
  const inline = runLine.replace(/^\s*run:\s*/, '').trim();
  if (inline !== '|' && inline !== '>') return inline;

  const body = [];
  for (let i = runIndex + 1; i < step.lines.length; i += 1) {
    const line = step.lines[i];
    if (line.trim() !== '' && indentOf(line) <= runIndent) break;
    body.push(line.trim());
  }
  return body.join('\n').trim();
}

/** Comentarios asociados al paso `setup-java`. */
function setupJavaComment(step) {
  return [
    ...step.leadingComments,
    ...step.innerComments,
    stepWithInlineComment(step, 'java-version'),
  ]
    .filter(Boolean)
    .join('\n');
}

/** Lista de emuladores pasados en `--only` al comando `emulators:exec`. */
function emulatorsFromRun(runCommand) {
  const match = /--only\s+([^\s]+)/.exec(runCommand ?? '');
  return match ? match[1].split(',').map((name) => name.trim()) : [];
}

describe('workflow E2E: Java 25 para los emuladores de Firebase (HU-0027)', () => {
  const workflow = readFileSync(WORKFLOW_PATH, 'utf8');
  const steps = parseJobSteps(workflow, 'e2e');
  const setupJavaIndex = steps.findIndex((step) => /^actions\/setup-java@/.test(stepUses(step) ?? ''));
  const setupJavaStep = setupJavaIndex >= 0 ? steps[setupJavaIndex] : null;
  const emulatorsIndex = steps.findIndex((step) =>
    /\bfirebase(?:-tools(?:@[^\s]+)?)?\s+emulators:exec\b/.test(stepRun(step) ?? ''),
  );
  const emulatorsStep = emulatorsIndex >= 0 ? steps[emulatorsIndex] : null;

  it('setup-java instala java-version 25 con una distribución configurada', () => {
    expect(setupJavaStep).not.toBeNull();
    const javaVersion = stepWithValue(setupJavaStep, 'java-version');
    const distribution = stepWithValue(setupJavaStep, 'distribution');
    expect(javaVersion).toBe('25');
    expect(distribution).toBeTruthy();
  });

  it('el comentario de setup-java explica que se necesita Java 25', () => {
    expect(setupJavaStep).not.toBeNull();
    const comment = setupJavaComment(setupJavaStep);
    expect(comment).toMatch(/\b(?:java|jdk)\s*25\b/i);
    expect(comment).toMatch(/firebase-tools|emulador|emulator/i);
    expect(comment).not.toMatch(/exige\s+(?:java|jdk)\s*21\b/i);
  });

  it('el job e2e instala Java 25 antes de arrancar todos los emuladores de Firebase', () => {
    expect(setupJavaIndex).toBeGreaterThanOrEqual(0);
    expect(emulatorsIndex).toBeGreaterThanOrEqual(0);
    expect(setupJavaIndex).toBeLessThan(emulatorsIndex);

    const javaVersion = Number(stepWithValue(setupJavaStep, 'java-version'));
    expect(javaVersion).toBeGreaterThanOrEqual(25);

    const emulators = emulatorsFromRun(stepRun(emulatorsStep));
    expect(emulators).toEqual(expect.arrayContaining(['auth', 'firestore', 'functions', 'storage']));
  });
});
