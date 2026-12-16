export type Severity = 'error' | 'warning' | 'info';

export interface Diagnostic {
  /** Stable check id, e.g. `mixin-class-missing`. */
  id: string;
  severity: Severity;
  message: string;
  /** How to fix the problem. */
  hint: string;
  /** File the problem was found in, relative to the project (or inside the jar). */
  file?: string;
}

export type TargetKind = 'directory' | 'jar';

export interface LintResult {
  target: string;
  kind: TargetKind;
  diagnostics: Diagnostic[];
  counts: Record<Severity, number>;
}

export interface LintOptions {
  /** Check ids to skip. */
  disable?: string[];
}

export interface Resource {
  /** Display path (relative to the project, or the entry name inside a jar). */
  path: string;
  data: Buffer;
}

/** Read-only view of a project folder or a built jar. */
export interface ProjectSource {
  kind: TargetKind;
  /** Read a resource by path relative to a resource root (e.g. `fabric.mod.json`). */
  readResource(rel: string): Resource | undefined;
  hasResource(rel: string): boolean;
  /** List resource files (relative paths) below a directory prefix such as `assets`. */
  listResources(prefix: string): string[];
  /** Does a class (dotted or slashed name, nested classes allowed) exist? */
  hasClass(name: string): boolean;
}
