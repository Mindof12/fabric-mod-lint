import { isObject, parseJson } from './json.js';
import { isUnsafeResourcePath } from './source.js';
import type { Diagnostic, ProjectSource, Severity } from './types.js';

export const ID_RE = /^[a-z][a-z0-9_-]{1,63}$/;
const ENVIRONMENTS = ['*', 'client', 'server'];
const DEP_SECTIONS = ['depends', 'recommends', 'suggests', 'breaks', 'conflicts'] as const;
const CODE_LANG_NOTE = 'Kotlin/Scala sources are matched by file name only.';

const VERSION_PART =
  '(?:\\*|[xX]|\\d+(?:\\.(?:\\d+|[xX*]))*(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?)';
const COMPARATOR_RE = new RegExp(`^(?:>=|<=|>|<|=|\\^|~)?${VERSION_PART}$`);
const SEMVER_RE = /^\d+(?:\.\d+)*(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

/** Is `s` a valid Fabric version predicate (space separated comparators are ANDed)? */
export function isValidPredicate(s: string): boolean {
  const t = s.trim();
  if (!t) return false;
  return t.split(/\s+/).every((part) => COMPARATOR_RE.test(part));
}

export interface CheckContext {
  src: ProjectSource;
  add(id: string, severity: Severity, message: string, hint: string, file?: string): void;
}

export function runChecks(src: ProjectSource): Diagnostic[] {
  const out: Diagnostic[] = [];
  const ctx: CheckContext = {
    src,
    add: (id, severity, message, hint, file) =>
      out.push({ id, severity, message, hint, ...(file ? { file } : {}) }),
  };

  const res = src.readResource('fabric.mod.json');
  if (!res) {
    ctx.add(
      'fmj-missing',
      'error',
      'fabric.mod.json was not found.',
      src.kind === 'directory'
        ? 'Create src/main/resources/fabric.mod.json, or pass the folder that contains it.'
        : 'Make sure the jar is a Fabric mod and fabric.mod.json is at the jar root.',
    );
    return out;
  }
  const file = res.path;
  const parsed = parseJson(res.data.toString('utf8'));
  if (!parsed.ok) {
    ctx.add('fmj-parse', 'error', `fabric.mod.json is not valid JSON: ${parsed.error}`, 'Fix the syntax error reported above.', file);
    return out;
  }
  if (parsed.lenient) {
    ctx.add(
      'fmj-nonstandard-json',
      'warning',
      'fabric.mod.json uses comments or trailing commas, which are not standard JSON.',
      'Remove comments and trailing commas; other tools (mod hosts, launchers) may reject the file.',
      file,
    );
  }
  if (!isObject(parsed.value)) {
    ctx.add('fmj-parse', 'error', 'fabric.mod.json must contain a JSON object.', 'Wrap the contents in { ... }.', file);
    return out;
  }
  const fmj = parsed.value;

  checkRequired(ctx, fmj, file);
  checkId(ctx, fmj, file);
  checkVersion(ctx, fmj, file);
  checkLicense(ctx, fmj, file);
  checkEnvironment(ctx, fmj, file);
  checkEntrypoints(ctx, fmj, file);
  checkMixins(ctx, fmj, file);
  checkAccessWidener(ctx, fmj, file);
  checkIcon(ctx, fmj, file);
  checkDependencies(ctx, fmj, file);
  checkNestedJars(ctx, fmj, file);
  checkLang(ctx);
  return out;
}

function checkRequired(ctx: CheckContext, fmj: Record<string, unknown>, file: string): void {
  for (const key of ['schemaVersion', 'id', 'version'] as const) {
    const v = fmj[key];
    if (v === undefined || v === null) {
      ctx.add('fmj-required', 'error', `Required field "${key}" is missing.`, `Add "${key}" to fabric.mod.json.`, file);
    }
  }
  const sv = fmj.schemaVersion;
  if (sv !== undefined && sv !== null) {
    if (typeof sv !== 'number') {
      ctx.add('fmj-field-type', 'error', '"schemaVersion" must be a number.', 'Use "schemaVersion": 1.', file);
    } else if (sv !== 1) {
      ctx.add('fmj-schema-version', 'warning', `"schemaVersion" is ${sv}; Fabric Loader currently understands 1.`, 'Use "schemaVersion": 1.', file);
    }
  }
  for (const key of ['id', 'version'] as const) {
    const v = fmj[key];
    if (v !== undefined && v !== null && typeof v !== 'string') {
      ctx.add('fmj-field-type', 'error', `"${key}" must be a string.`, `Quote the value of "${key}".`, file);
    }
  }
}

function checkId(ctx: CheckContext, fmj: Record<string, unknown>, file: string): void {
  const ids: Array<[string, unknown]> = [['id', fmj.id]];
  if (Array.isArray(fmj.provides)) fmj.provides.forEach((p) => ids.push(['provides', p]));
  for (const [key, id] of ids) {
    if (typeof id !== 'string') continue;
    if (!ID_RE.test(id)) {
      const lower = id.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
      ctx.add(
        'id-format',
        'error',
        `"${key}" value "${id}" is not a valid mod id (2-64 chars, starts with a lowercase letter, then a-z 0-9 _ -).`,
        `Use something like "${/^[a-z]/.test(lower) ? lower : `mod_${lower}`}".`,
        file,
      );
    }
  }
}

function checkVersion(ctx: CheckContext, fmj: Record<string, unknown>, file: string): void {
  const v = fmj.version;
  if (typeof v !== 'string') return;
  if (v.includes('${')) {
    if (ctx.src.kind === 'jar') {
      ctx.add(
        'version-placeholder',
        'error',
        `"version" is still the unexpanded placeholder "${v}".`,
        'Make sure processResources expands ${version} (inputs.property + filesMatching) before building the release jar.',
        file,
      );
    }
    return;
  }
  if (!SEMVER_RE.test(v)) {
    ctx.add(
      'version-format',
      'warning',
      `"version" "${v}" is not a semantic version.`,
      'Use MAJOR.MINOR.PATCH, optionally with -prerelease or +build (for example 1.2.3).',
      file,
    );
  }
  if (ctx.src.kind === 'jar') {
    for (const key of ['name', 'description']) {
      const s = fmj[key];
      if (typeof s === 'string' && s.includes('${')) {
        ctx.add('placeholder-unexpanded', 'warning', `"${key}" contains an unexpanded placeholder.`, 'Expand the placeholder in processResources or remove it.', file);
      }
    }
  }
}

function checkLicense(ctx: CheckContext, fmj: Record<string, unknown>, file: string): void {
  const l = fmj.license;
  const ok =
    (typeof l === 'string' && l.trim() !== '') ||
    (Array.isArray(l) && l.length > 0 && l.every((x) => typeof x === 'string' && x.trim() !== ''));
  if (!ok) {
    ctx.add('license-missing', 'warning', 'No "license" is declared.', 'Add "license": "MIT" (or your SPDX identifier).', file);
  }
}

function checkEnvironment(ctx: CheckContext, fmj: Record<string, unknown>, file: string): void {
  const e = fmj.environment;
  if (e === undefined) return;
  if (typeof e !== 'string' || !ENVIRONMENTS.includes(e)) {
    ctx.add('environment-invalid', 'error', `"environment" must be one of ${ENVIRONMENTS.map((x) => `"${x}"`).join(', ')}.`, 'Use "*", "client" or "server".', file);
  }
}

function checkEntrypoints(ctx: CheckContext, fmj: Record<string, unknown>, file: string): void {
  const eps = fmj.entrypoints;
  if (eps === undefined) return;
  if (!isObject(eps)) {
    ctx.add('entrypoint-format', 'error', '"entrypoints" must be an object mapping entrypoint types to arrays.', 'Use "entrypoints": { "main": ["com.example.Mod"] }.', file);
    return;
  }
  for (const [type, list] of Object.entries(eps)) {
    if (!Array.isArray(list)) {
      ctx.add('entrypoint-format', 'error', `Entrypoint "${type}" must be an array.`, `Use "${type}": ["com.example.Entry"].`, file);
      continue;
    }
    for (const item of list) {
      let value: unknown = item;
      let adapter = 'default';
      if (isObject(item)) {
        value = item.value;
        if (typeof item.adapter === 'string') adapter = item.adapter;
      }
      if (typeof value !== 'string' || value.trim() === '') {
        ctx.add('entrypoint-format', 'error', `Entrypoint "${type}" has an entry without a string value.`, 'Use a class name or an object { "value": "...", "adapter": "..." }.', file);
        continue;
      }
      const cls = value.split('::')[0]!;
      if (!/^[\w$]+(\.[\w$]+)*$/.test(cls)) {
        ctx.add('entrypoint-format', 'error', `Entrypoint "${value}" is not a valid class reference.`, 'Use a fully qualified class name, optionally followed by ::member.', file);
        continue;
      }
      if (!ctx.src.hasClass(cls)) {
        const looseSource = ctx.src.kind === 'directory' && adapter !== 'default';
        ctx.add(
          'entrypoint-class-missing',
          looseSource ? 'warning' : 'error',
          `Entrypoint "${type}" class ${cls} was not found${ctx.src.kind === 'jar' ? ' in the jar' : ' in the sources'}.`,
          ctx.src.kind === 'jar'
            ? 'Check the package name and that the class is included in the jar.'
            : `Check the package name and the file location. ${CODE_LANG_NOTE}`,
          file,
        );
      }
    }
  }
}

function checkMixins(ctx: CheckContext, fmj: Record<string, unknown>, file: string): void {
  const m = fmj.mixins;
  if (m === undefined) return;
  if (!Array.isArray(m)) {
    ctx.add('mixin-entry-format', 'error', '"mixins" must be an array.', 'Use "mixins": ["mymod.mixins.json"].', file);
    return;
  }
  const seen = new Set<string>();
  for (const item of m) {
    let cfg: unknown = item;
    if (isObject(item)) {
      cfg = item.config;
      const env = item.environment;
      if (env !== undefined && (typeof env !== 'string' || !ENVIRONMENTS.includes(env))) {
        ctx.add('environment-invalid', 'error', `Mixin entry environment "${String(env)}" is invalid.`, 'Use "*", "client" or "server".', file);
      }
    }
    if (typeof cfg !== 'string' || cfg.trim() === '') {
      ctx.add('mixin-entry-format', 'error', 'A "mixins" entry must be a file name or { "config": "...", "environment": "..." }.', 'Fix the entry.', file);
      continue;
    }
    if (seen.has(cfg)) {
      ctx.add('mixin-duplicate', 'warning', `Mixin config "${cfg}" is listed more than once.`, 'Remove the duplicate entry.', file);
      continue;
    }
    seen.add(cfg);
    checkMixinConfig(ctx, cfg, file);
  }
}

function badPath(ctx: CheckContext, what: string, p: string, file: string): boolean {
  if (!isUnsafeResourcePath(p)) return false;
  ctx.add('resource-path-invalid', 'error', `${what} "${p}" points outside the project resources.`, 'Use a path relative to the resources root without ".." segments or drive letters.', file);
  return true;
}

function checkMixinConfig(ctx: CheckContext, name: string, fmjFile: string): void {
  if (badPath(ctx, 'Mixin config', name, fmjFile)) return;
  const res = ctx.src.readResource(name);
  if (!res) {
    ctx.add('mixin-config-missing', 'error', `Mixin config "${name}" is referenced but does not exist.`, `Create ${name} next to fabric.mod.json or fix the name.`, fmjFile);
    return;
  }
  const file = res.path;
  const parsed = parseJson(res.data.toString('utf8'));
  if (!parsed.ok || !isObject(parsed.value)) {
    ctx.add('mixin-parse', 'error', `Mixin config "${name}" is not a valid JSON object.`, 'Fix the JSON syntax.', file);
    return;
  }
  const cfg = parsed.value;
  const pkg = cfg.package;
  if (typeof pkg !== 'string' || pkg.trim() === '') {
    ctx.add('mixin-package', 'error', `Mixin config "${name}" has no "package".`, 'Add "package": "com.example.mymod.mixin".', file);
  }
  const level = cfg.compatibilityLevel;
  if (level === undefined) {
    ctx.add('mixin-compat-level', 'warning', `Mixin config "${name}" does not set "compatibilityLevel".`, 'Add "compatibilityLevel": "JAVA_21" (match your target Java version).', file);
  } else if (typeof level !== 'string' || !/^JAVA_\d+$/.test(level)) {
    ctx.add('mixin-compat-level', 'error', `Mixin config "${name}" has an invalid "compatibilityLevel".`, 'Use a value such as "JAVA_17" or "JAVA_21".', file);
  }
  const refmap = cfg.refmap;
  if (ctx.src.kind === 'jar' && typeof refmap === 'string' && !isUnsafeResourcePath(refmap) && !ctx.src.hasResource(refmap)) {
    ctx.add('mixin-refmap', 'warning', `Refmap "${refmap}" of "${name}" is missing from the jar.`, 'Make sure the annotation processor ran and the refmap is packaged.', file);
  }
  const listed = new Set<string>();
  for (const key of ['mixins', 'client', 'server']) {
    const arr = cfg[key];
    if (arr === undefined) continue;
    if (!Array.isArray(arr) || arr.some((x) => typeof x !== 'string')) {
      ctx.add('mixin-parse', 'error', `"${key}" in "${name}" must be an array of class names.`, 'Fix the array.', file);
      continue;
    }
    for (const cls of arr as string[]) {
      if (listed.has(cls)) {
        ctx.add('mixin-duplicate', 'warning', `Mixin class "${cls}" is listed more than once in "${name}".`, 'Remove the duplicate entry.', file);
        continue;
      }
      listed.add(cls);
      if (typeof pkg === 'string' && pkg.trim() !== '' && !ctx.src.hasClass(`${pkg}.${cls}`)) {
        ctx.add(
          'mixin-class-missing',
          'error',
          `Mixin class ${pkg}.${cls} listed in "${name}" does not exist.`,
          'Create the class, fix the name, or remove it from the config.',
          file,
        );
      }
    }
  }
}

function checkAccessWidener(ctx: CheckContext, fmj: Record<string, unknown>, file: string): void {
  const aw = fmj.accessWidener;
  if (aw === undefined) return;
  if (typeof aw !== 'string' || aw.trim() === '') {
    ctx.add('accesswidener-missing', 'error', '"accessWidener" must be a file name.', 'Use "accessWidener": "mymod.accesswidener".', file);
    return;
  }
  if (badPath(ctx, 'Access widener', aw, file)) return;
  const res = ctx.src.readResource(aw);
  if (!res) {
    ctx.add('accesswidener-missing', 'error', `Access widener "${aw}" does not exist.`, `Create ${aw} or remove "accessWidener".`, file);
    return;
  }
  const text = res.data.toString('utf8').replace(/^﻿/, '');
  const header = text
    .split(/\r?\n/)
    .map((l) => l.replace(/#.*$/, '').trim())
    .find((l) => l !== '');
  if (header === undefined || !/^accessWidener\s+v[12]\s+(named|intermediary)$/.test(header)) {
    ctx.add(
      'accesswidener-header',
      'error',
      `Access widener "${aw}" has an invalid header${header ? ` ("${header}")` : ''}.`,
      'The first line must be "accessWidener v2 named" (or v1, or intermediary).',
      res.path,
    );
  }
}

function checkIcon(ctx: CheckContext, fmj: Record<string, unknown>, file: string): void {
  const icon = fmj.icon;
  if (icon === undefined) {
    ctx.add('icon-undeclared', 'info', 'No "icon" is declared.', 'Add "icon": "assets/<modid>/icon.png" so launchers and mod menus can show it.', file);
    return;
  }
  const paths: string[] = [];
  if (typeof icon === 'string') paths.push(icon);
  else if (isObject(icon) && Object.values(icon).every((p) => typeof p === 'string')) {
    paths.push(...(Object.values(icon) as string[]));
  } else {
    ctx.add('icon-format', 'error', '"icon" must be a path or an object mapping sizes to paths.', 'Use "icon": "assets/mymod/icon.png".', file);
    return;
  }
  for (const p of paths) {
    if (badPath(ctx, 'Icon', p, file)) continue;
    if (!ctx.src.hasResource(p)) {
      ctx.add('icon-missing', 'error', `Icon "${p}" does not exist.`, 'Add the file under resources or fix the path.', file);
    }
  }
}

function checkDependencies(ctx: CheckContext, fmj: Record<string, unknown>, file: string): void {
  for (const section of DEP_SECTIONS) {
    const deps = fmj[section];
    if (deps === undefined) continue;
    if (!isObject(deps)) {
      ctx.add('dependency-format', 'error', `"${section}" must be an object mapping mod ids to version predicates.`, `Use "${section}": { "fabricloader": ">=0.15" }.`, file);
      continue;
    }
    for (const [dep, value] of Object.entries(deps)) {
      const preds = typeof value === 'string' ? [value] : Array.isArray(value) ? value : null;
      if (!preds || preds.length === 0 || preds.some((p) => typeof p !== 'string')) {
        ctx.add('dependency-format', 'error', `"${section}" entry "${dep}" must be a version predicate string or an array of strings.`, 'Use ">=1.0.0", "*", or ["1.x", "2.x"].', file);
        continue;
      }
      for (const p of preds as string[]) {
        if (p.includes('${')) continue; // expanded at build time
        if (!isValidPredicate(p)) {
          ctx.add(
            'dependency-predicate',
            'error',
            `"${section}" entry "${dep}" has an invalid version predicate "${p}".`,
            /\|\|/.test(p)
              ? 'Fabric has no "||"; use an array for alternatives, e.g. ["1.x", "2.x"].'
              : 'Use comparators like ">=1.2.3", "~1.2", "^1", "1.2.x" or "*"; separate ANDed ones with spaces.',
            file,
          );
        }
      }
    }
  }
}

function checkNestedJars(ctx: CheckContext, fmj: Record<string, unknown>, file: string): void {
  const jars = fmj.jars;
  if (!Array.isArray(jars) || ctx.src.kind !== 'jar') return;
  for (const j of jars) {
    const f = isObject(j) ? j.file : undefined;
    if (typeof f === 'string' && !ctx.src.hasResource(f)) {
      ctx.add('jar-nested-missing', 'error', `Nested jar "${f}" is listed in "jars" but is not in the jar.`, 'Make sure the include/jarJar step ran.', file);
    }
  }
}

function checkLang(ctx: CheckContext): void {
  for (const rel of ctx.src.listResources('assets')) {
    if (!/^assets\/[^/]+\/lang\/[^/]+\.json$/.test(rel)) continue;
    const res = ctx.src.readResource(rel);
    if (!res) continue;
    const parsed = parseJson(res.data.toString('utf8'));
    if (!parsed.ok) {
      ctx.add('lang-parse', 'error', `Language file is not valid JSON: ${parsed.error}`, 'Fix the syntax error (often a missing comma or quote).', res.path);
    } else if (!isObject(parsed.value)) {
      ctx.add('lang-parse', 'error', 'Language file must contain a JSON object of translation keys.', 'Wrap the entries in { ... }.', res.path);
    }
  }
}
