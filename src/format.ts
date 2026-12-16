import { posix, relative, sep } from 'node:path';
import type { LintResult, Severity } from './types.js';

export type OutputFormat = 'text' | 'json' | 'github';

export interface Summary {
  errors: number;
  warnings: number;
  infos: number;
}

export function summarize(results: LintResult[]): Summary {
  const s: Summary = { errors: 0, warnings: 0, infos: 0 };
  for (const r of results) {
    s.errors += r.counts.error;
    s.warnings += r.counts.warning;
    s.infos += r.counts.info;
  }
  return s;
}

export function formatText(results: LintResult[]): string {
  const lines: string[] = [];
  for (const r of results) {
    lines.push(`${r.target} (${r.kind})`);
    if (r.diagnostics.length === 0) lines.push('  no problems found');
    for (const d of r.diagnostics) {
      lines.push(`  ${d.severity.padEnd(7)} ${d.id}  ${d.message}`);
      if (d.file) lines.push(`          in ${d.file}`);
      lines.push(`          fix: ${d.hint}`);
    }
    lines.push('');
  }
  const s = summarize(results);
  lines.push(`${s.errors} error(s), ${s.warnings} warning(s), ${s.infos} note(s)`);
  return lines.join('\n') + '\n';
}

export function formatJson(results: LintResult[]): string {
  const s = summarize(results);
  return JSON.stringify({ results, summary: s }, null, 2) + '\n';
}

function escData(s: string): string {
  return s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}
function escProp(s: string): string {
  return escData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');
}

const LEVEL: Record<Severity, string> = { error: 'error', warning: 'warning', info: 'notice' };

/** GitHub Actions workflow commands (`::error file=...::message`). */
export function formatGithub(results: LintResult[], cwd: string = process.cwd()): string {
  const lines: string[] = [];
  for (const r of results) {
    const rel = relative(cwd, r.target).split(sep).join('/') || '.';
    for (const d of r.diagnostics) {
      let file: string;
      if (r.kind === 'jar') file = rel;
      else file = d.file ? posix.normalize(posix.join(rel, d.file)) : rel;
      const msg = `${d.message} Fix: ${d.hint}`;
      lines.push(`::${LEVEL[d.severity]} file=${escProp(file)},title=${escProp(d.id)}::${escData(msg)}`);
    }
  }
  return lines.length ? lines.join('\n') + '\n' : '';
}
