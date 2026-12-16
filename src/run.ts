import { formatGithub, formatJson, formatText, summarize, type OutputFormat } from './format.js';
import { lint } from './lint.js';
import type { LintResult } from './types.js';

export interface RunOptions {
  paths: string[];
  format?: OutputFormat;
  /** Fail when more warnings than this are reported. Default: unlimited. */
  maxWarnings?: number;
  disable?: string[];
  cwd?: string;
}

export interface RunOutcome {
  results: LintResult[];
  output: string;
  exitCode: 0 | 1;
}

export function run(opts: RunOptions): RunOutcome {
  const results = opts.paths.map((p) => lint(p, { disable: opts.disable ?? [] }));
  const format = opts.format ?? 'text';
  const output =
    format === 'json' ? formatJson(results) : format === 'github' ? formatGithub(results, opts.cwd) : formatText(results);
  const s = summarize(results);
  const max = opts.maxWarnings ?? Infinity;
  const exitCode = s.errors > 0 || s.warnings > max ? 1 : 0;
  return { results, output, exitCode };
}
