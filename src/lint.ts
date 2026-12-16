import { existsSync, readFileSync, statSync } from 'node:fs';
import { runChecks } from './checks.js';
import { DirSource, JarSource } from './source.js';
import type { Diagnostic, LintOptions, LintResult, ProjectSource, Severity, TargetKind } from './types.js';
import { ZipError, ZipReader } from './zip.js';

function finish(target: string, kind: TargetKind, all: Diagnostic[], opts: LintOptions): LintResult {
  const disabled = new Set(opts.disable ?? []);
  const diagnostics = all.filter((d) => !disabled.has(d.id));
  const counts: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
  for (const d of diagnostics) counts[d.severity]++;
  return { target, kind, diagnostics, counts };
}

/** Lint an already opened project source. */
export function lintSource(src: ProjectSource, target: string, opts: LintOptions = {}): LintResult {
  return finish(target, src.kind, runChecks(src), opts);
}

/** Lint a project folder or a built .jar. Never throws for bad input; problems become diagnostics. */
export function lint(target: string, opts: LintOptions = {}): LintResult {
  if (!existsSync(target)) {
    return finish(target, 'directory', [
      { id: 'target-missing', severity: 'error', message: `"${target}" does not exist.`, hint: 'Pass a project folder or a .jar file.' },
    ], opts);
  }
  if (statSync(target).isDirectory()) {
    return lintSource(new DirSource(target), target, opts);
  }
  try {
    return lintSource(new JarSource(new ZipReader(readFileSync(target))), target, opts);
  } catch (e) {
    {
      const msg = e instanceof ZipError ? e.message : 'file could not be read';
      return finish(target, 'jar', [
        { id: 'jar-unreadable', severity: 'error', message: `Cannot read "${target}" as a jar: ${msg}.`, hint: 'Make sure the file is a complete, unencrypted .jar built by Gradle.' },
      ], opts);
    }
  }
}
