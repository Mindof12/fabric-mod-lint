import { formatGithub, summarize } from './format.js';
import { run } from './run.js';

export interface ActionOutcome {
  stdout: string;
  exitCode: 0 | 1;
}

/** GitHub Action entry logic: reads INPUT_* env vars, prints workflow commands. */
export function runAction(env: Record<string, string | undefined>, cwd: string = process.cwd()): ActionOutcome {
  const paths = (env.INPUT_PATH ?? '.')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const failOnWarnings = (env['INPUT_FAIL-ON-WARNINGS'] ?? '').trim().toLowerCase() === 'true';
  const outcome = run({
    paths: paths.length ? paths : ['.'],
    format: 'github',
    cwd,
    ...(failOnWarnings ? { maxWarnings: 0 } : {}),
  });
  const s = summarize(outcome.results);
  let stdout = outcome.output;
  stdout += `fabric-mod-lint: ${s.errors} error(s), ${s.warnings} warning(s), ${s.infos} note(s)\n`;
  if (outcome.exitCode === 1) {
    stdout += `::error title=fabric-mod-lint::Lint failed${failOnWarnings ? ' (warnings are treated as failures)' : ''}.\n`;
  }
  return { stdout, exitCode: outcome.exitCode };
}
