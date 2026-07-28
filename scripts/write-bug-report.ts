import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  RESULTS_JSON,
  getBugCollectorState,
  type BugCollectorState,
} from '../test/helpers/bugs.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bugsMd = path.join(root, 'BUGS.md');
const matrixMd = path.join(root, 'TEST_MATRIX.md');

function renderBugs(state: BugCollectorState): string {
  const mustFail = state.cases.filter(
    (c) => c.kind === 'must-pass' && c.status === 'fail',
  );
  const probes = state.cases.filter((c) => c.kind === 'probe');
  const lines: string[] = [
    '# NoBugDB + nobugdb-orm integration bugs',
    '',
    `Generated: ${state.generatedAt}`,
    `Targets: ${state.targets.db} + ${state.targets.orm}`,
    '',
    '## Summary',
    '',
    `- Total cases: ${state.cases.length}`,
    `- Total probes: ${probes.length}`,
    `- Confirmed bugs: ${state.bugs.length}`,
    `- Must-pass failures: ${mustFail.length}`,
    '',
  ];

  if (mustFail.length > 0) {
    lines.push('## Must-pass failures', '');
    for (const c of mustFail) {
      lines.push(`- **${c.suite} > ${c.name}**: ${c.detail ?? 'failed'}`);
    }
    lines.push('');
  }

  lines.push('## Bugs', '');
  if (state.bugs.length === 0) {
    lines.push('_No probe bugs confirmed in this run._', '');
  } else {
    for (const bug of state.bugs) {
      lines.push(`### ${bug.id}`);
      lines.push(`- Title: ${bug.title}`);
      lines.push(`- Component: ${bug.component}`);
      lines.push(`- Severity: ${bug.severity}`);
      lines.push(`- Scenario: ${bug.scenario}`);
      lines.push(`- Expected: ${bug.expected}`);
      lines.push(`- Actual: ${bug.actual}`);
      lines.push(`- Repro: ${bug.repro}`);
      if (bug.notes) {
        lines.push(`- Notes: ${bug.notes}`);
      }
      lines.push('');
    }
  }

  return lines.join('\n');
}

function renderMatrix(state: BugCollectorState): string {
  const lines: string[] = [
    '# Test matrix',
    '',
    `Generated: ${state.generatedAt}`,
    '',
    '| Suite | Case | Kind | Status | Bug |',
    '| --- | --- | --- | --- | --- |',
  ];

  for (const c of state.cases) {
    const name = c.name.includes(' > ') ? c.name.split(' > ').slice(1).join(' > ') : c.name;
    lines.push(
      `| ${c.suite} | ${name} | ${c.kind} | ${c.status} | ${c.bugId ?? ''} |`,
    );
  }

  lines.push('');
  return lines.join('\n');
}

function main(): void {
  if (!fs.existsSync(RESULTS_JSON)) {
    console.error(`Missing ${RESULTS_JSON}. Run vitest first.`);
    process.exit(1);
  }

  const state = getBugCollectorState();
  state.generatedAt = new Date().toISOString();
  fs.writeFileSync(RESULTS_JSON, JSON.stringify(state, null, 2), 'utf8');
  fs.writeFileSync(bugsMd, renderBugs(state), 'utf8');
  fs.writeFileSync(matrixMd, renderMatrix(state), 'utf8');

  console.log(`Wrote ${bugsMd}`);
  console.log(`Wrote ${matrixMd}`);
  console.log(
    `Bugs: ${state.bugs.length}, must-pass failures: ${
      state.cases.filter((c) => c.kind === 'must-pass' && c.status === 'fail').length
    }`,
  );
}

main();
