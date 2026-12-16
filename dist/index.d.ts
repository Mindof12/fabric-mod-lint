type Severity = 'error' | 'warning' | 'info';
interface Diagnostic {
    /** Stable check id, e.g. `mixin-class-missing`. */
    id: string;
    severity: Severity;
    message: string;
    /** How to fix the problem. */
    hint: string;
    /** File the problem was found in, relative to the project (or inside the jar). */
    file?: string;
}
type TargetKind = 'directory' | 'jar';
interface LintResult {
    target: string;
    kind: TargetKind;
    diagnostics: Diagnostic[];
    counts: Record<Severity, number>;
}
interface LintOptions {
    /** Check ids to skip. */
    disable?: string[];
}
interface Resource {
    /** Display path (relative to the project, or the entry name inside a jar). */
    path: string;
    data: Buffer;
}
/** Read-only view of a project folder or a built jar. */
interface ProjectSource {
    kind: TargetKind;
    /** Read a resource by path relative to a resource root (e.g. `fabric.mod.json`). */
    readResource(rel: string): Resource | undefined;
    hasResource(rel: string): boolean;
    /** List resource files (relative paths) below a directory prefix such as `assets`. */
    listResources(prefix: string): string[];
    /** Does a class (dotted or slashed name, nested classes allowed) exist? */
    hasClass(name: string): boolean;
}

/** Lint an already opened project source. */
declare function lintSource(src: ProjectSource, target: string, opts?: LintOptions): LintResult;
/** Lint a project folder or a built .jar. Never throws for bad input; problems become diagnostics. */
declare function lint(target: string, opts?: LintOptions): LintResult;

declare const ID_RE: RegExp;
/** Is `s` a valid Fabric version predicate (space separated comparators are ANDed)? */
declare function isValidPredicate(s: string): boolean;
declare function runChecks(src: ProjectSource): Diagnostic[];

type OutputFormat = 'text' | 'json' | 'github';
interface Summary {
    errors: number;
    warnings: number;
    infos: number;
}
declare function summarize(results: LintResult[]): Summary;
declare function formatText(results: LintResult[]): string;
declare function formatJson(results: LintResult[]): string;
/** GitHub Actions workflow commands (`::error file=...::message`). */
declare function formatGithub(results: LintResult[], cwd?: string): string;

interface RunOptions {
    paths: string[];
    format?: OutputFormat;
    /** Fail when more warnings than this are reported. Default: unlimited. */
    maxWarnings?: number;
    disable?: string[];
    cwd?: string;
}
interface RunOutcome {
    results: LintResult[];
    output: string;
    exitCode: 0 | 1;
}
declare function run(opts: RunOptions): RunOutcome;

interface ActionOutcome {
    stdout: string;
    exitCode: 0 | 1;
}
/** GitHub Action entry logic: reads INPUT_* env vars, prints workflow commands. */
declare function runAction(env: Record<string, string | undefined>, cwd?: string): ActionOutcome;

declare class ZipError extends Error {
    constructor(message: string);
}
/** Minimal read-only zip reader (stored and deflate entries, no zip64, no encryption). */
declare class ZipReader {
    private readonly buf;
    private readonly entries;
    private inflated;
    constructor(buf: Buffer);
    private parse;
    names(): string[];
    has(name: string): boolean;
    /** Returns the uncompressed bytes of an entry, or undefined if it does not exist. */
    read(name: string): Buffer | undefined;
    private readEntry;
    private account;
}

declare class DirSource implements ProjectSource {
    readonly kind: "directory";
    private readonly root;
    private readonly resourceRoots;
    private readonly codeRoots;
    constructor(dir: string);
    readResource(rel: string): Resource | undefined;
    hasResource(rel: string): boolean;
    listResources(prefix: string): string[];
    hasClass(name: string): boolean;
}
declare class JarSource implements ProjectSource {
    private readonly zip;
    readonly kind: "jar";
    constructor(zip: ZipReader);
    readResource(rel: string): Resource | undefined;
    hasResource(rel: string): boolean;
    listResources(prefix: string): string[];
    hasClass(name: string): boolean;
}

type JsonParse = {
    ok: true;
    value: unknown;
    lenient: boolean;
} | {
    ok: false;
    error: string;
};
/** Strict JSON first; falls back to a lenient parse (comments, trailing commas) and flags it. */
declare function parseJson(raw: string): JsonParse;

export { type Diagnostic, DirSource, ID_RE, JarSource, type LintOptions, type LintResult, type OutputFormat, type ProjectSource, type Resource, type RunOptions, type RunOutcome, type Severity, type Summary, type TargetKind, ZipError, ZipReader, formatGithub, formatJson, formatText, isValidPredicate, lint, lintSource, parseJson, run, runAction, runChecks, summarize };
