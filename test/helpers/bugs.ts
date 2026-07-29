import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type BugComponent = 'db' | 'orm' | 'integration';
export type BugSeverity = 'Critical' | 'High' | 'Medium' | 'Low';
export type CaseKind = 'must-pass' | 'probe';
export type CaseStatus = 'pass' | 'fail' | 'bug';

export interface BugRecord {
  id: string;
  title: string;
  component: BugComponent;
  severity: BugSeverity;
  scenario: string;
  expected: string;
  actual: string;
  repro: string;
  notes?: string;
}

export interface CaseRecord {
  suite: string;
  name: string;
  kind: CaseKind;
  status: CaseStatus;
  bugId?: string;
  detail?: string;
}

export interface BugCollectorState {
  generatedAt: string;
  targets: {
    db: string;
    orm: string;
  };
  cases: CaseRecord[];
  bugs: BugRecord[];
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const RESULTS_DIR = path.join(root, 'test-results');
export const RESULTS_JSON = path.join(RESULTS_DIR, 'bugs.json');

function emptyState(): BugCollectorState {
  return {
    generatedAt: new Date().toISOString(),
    targets: {
      db: 'aram4774/nobugdb:latest',
      orm: 'nobugdb-orm@0.1.3',
    },
    cases: [],
    bugs: [],
  };
}

function loadState(): BugCollectorState {
  try {
    if (fs.existsSync(RESULTS_JSON)) {
      return JSON.parse(fs.readFileSync(RESULTS_JSON, 'utf8')) as BugCollectorState;
    }
  } catch {
    // fall through
  }
  return emptyState();
}

let state: BugCollectorState = loadState();

export function resetBugCollector(): void {
  state = emptyState();
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  persist();
}

export function getBugCollectorState(): BugCollectorState {
  return loadState();
}

function mutate(fn: (s: BugCollectorState) => void): void {
  state = loadState();
  fn(state);
  persist();
}

export function recordPass(
  suite: string,
  name: string,
  kind: CaseKind = 'must-pass',
): void {
  mutate((s) => {
    s.cases.push({ suite, name, kind, status: 'pass' });
  });
}

export function recordMustFail(
  suite: string,
  name: string,
  detail: string,
): void {
  mutate((s) => {
    s.cases.push({
      suite,
      name,
      kind: 'must-pass',
      status: 'fail',
      detail,
    });
  });
}

export function recordBug(input: Omit<BugRecord, 'id'> & { id?: string }): string {
  let id = input.id ?? '';
  mutate((s) => {
    id = input.id ?? `BUG-${String(s.bugs.length + 1).padStart(3, '0')}`;
    const bug: BugRecord = {
      id,
      title: input.title,
      component: input.component,
      severity: input.severity,
      scenario: input.scenario,
      expected: input.expected,
      actual: input.actual,
      repro: input.repro,
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
    };
    s.bugs.push(bug);
    s.cases.push({
      suite: suiteFromScenario(input.scenario),
      name: input.scenario,
      kind: 'probe',
      status: 'bug',
      bugId: id,
      detail: input.actual,
    });
  });
  return id;
}

export function recordProbePass(suite: string, name: string, note?: string): void {
  mutate((s) => {
    s.cases.push({
      suite,
      name,
      kind: 'probe',
      status: 'pass',
      ...(note !== undefined ? { detail: note } : {}),
    });
  });
}

/**
 * Soft-fail probe: failures become BUGS.md entries; suite stays green.
 */
export async function probe(
  meta: {
    suite: string;
    name: string;
    title: string;
    component: BugComponent;
    severity: BugSeverity;
    expected: string;
    repro: string;
    notes?: string;
    bugId?: string;
  },
  fn: () => Promise<void>,
): Promise<boolean> {
  try {
    await fn();
    recordProbePass(meta.suite, meta.name);
    return true;
  } catch (err) {
    const actual = err instanceof Error ? err.message : String(err);
    recordBug({
      id: meta.bugId,
      title: meta.title,
      component: meta.component,
      severity: meta.severity,
      scenario: `${meta.suite} > ${meta.name}`,
      expected: meta.expected,
      actual,
      repro: meta.repro,
      ...(meta.notes !== undefined ? { notes: meta.notes } : {}),
    });
    return false;
  }
}

function suiteFromScenario(scenario: string): string {
  const idx = scenario.indexOf(' > ');
  return idx >= 0 ? scenario.slice(0, idx) : scenario;
}

function persist(): void {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  fs.writeFileSync(RESULTS_JSON, JSON.stringify(state, null, 2), 'utf8');
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Must-pass wrapper: records pass/fail and rethrows on failure. */
export async function must(
  suite: string,
  name: string,
  fn: () => Promise<void>,
): Promise<void> {
  try {
    await fn();
    recordPass(suite, name, 'must-pass');
  } catch (err) {
    recordMustFail(suite, name, errorMessage(err));
    throw err;
  }
}
