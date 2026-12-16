"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var src_exports = {};
__export(src_exports, {
  DirSource: () => DirSource,
  ID_RE: () => ID_RE,
  JarSource: () => JarSource,
  ZipError: () => ZipError,
  ZipReader: () => ZipReader,
  formatGithub: () => formatGithub,
  formatJson: () => formatJson,
  formatText: () => formatText,
  isValidPredicate: () => isValidPredicate,
  lint: () => lint,
  lintSource: () => lintSource,
  parseJson: () => parseJson,
  run: () => run,
  runAction: () => runAction,
  runChecks: () => runChecks,
  summarize: () => summarize
});
module.exports = __toCommonJS(src_exports);

// src/lint.ts
var import_node_fs2 = require("fs");

// src/json.ts
function toStrict(text) {
  let out = "";
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < n && text[j] !== '"') {
        if (text[j] === "\\") j++;
        j++;
      }
      out += text.slice(i, j + 1);
      i = j + 1;
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < n && text[i] !== "\n") i++;
    } else if (c === "/" && text[i + 1] === "*") {
      const e = text.indexOf("*/", i + 2);
      i = e < 0 ? n : e + 2;
    } else if (c === ",") {
      let j = i + 1;
      while (j < n && /\s/.test(text[j])) j++;
      if (text[j] === "}" || text[j] === "]") i++;
      else {
        out += c;
        i++;
      }
    } else {
      out += c;
      i++;
    }
  }
  return out;
}
function parseJson(raw) {
  const text = raw.charCodeAt(0) === 65279 ? raw.slice(1) : raw;
  try {
    return { ok: true, value: JSON.parse(text), lenient: false };
  } catch (e) {
    try {
      return { ok: true, value: JSON.parse(toStrict(text)), lenient: true };
    } catch {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
}
function isObject(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

// src/source.ts
var import_node_fs = require("fs");
var import_node_path = require("path");
var posix = (p) => p.split(import_node_path.sep).join("/");
var CODE_EXTS = [".java", ".kt", ".scala", ".groovy"];
function listDirs(dir) {
  try {
    return (0, import_node_fs.readdirSync)(dir).filter((n) => (0, import_node_fs.statSync)((0, import_node_path.join)(dir, n)).isDirectory()).sort();
  } catch {
    return [];
  }
}
function walk(dir, base, out) {
  let names;
  try {
    names = (0, import_node_fs.readdirSync)(dir);
  } catch {
    return;
  }
  for (const n of names.sort()) {
    const full = (0, import_node_path.join)(dir, n);
    if ((0, import_node_fs.statSync)(full).isDirectory()) walk(full, `${base}${n}/`, out);
    else out.push(`${base}${n}`);
  }
}
function normalizeRel(rel) {
  return rel.replace(/\\/g, "/").replace(/^\/+/, "");
}
function isUnsafeResourcePath(rel) {
  const r = rel.replace(/\\/g, "/");
  if (r.includes("\0") || /^[a-zA-Z]:/.test(r)) return true;
  return r.split("/").some((seg) => seg === "..");
}
function inside(root, full) {
  const rel = (0, import_node_path.relative)(root, full);
  return rel !== "" && !rel.startsWith("..") && !(0, import_node_path.isAbsolute)(rel);
}
function existsExact(root, relPosix, wantFile) {
  let cur = root;
  const segs = relPosix.split("/").filter((x) => x !== "" && x !== ".");
  if (segs.length === 0) return false;
  for (let i = 0; i < segs.length; i++) {
    let names;
    try {
      names = (0, import_node_fs.readdirSync)(cur);
    } catch {
      return false;
    }
    if (!names.includes(segs[i])) return false;
    cur = (0, import_node_path.join)(cur, segs[i]);
  }
  try {
    const st = (0, import_node_fs.statSync)(cur);
    return wantFile ? st.isFile() : st.isDirectory();
  } catch {
    return false;
  }
}
var DirSource = class {
  kind = "directory";
  root;
  resourceRoots = [];
  codeRoots = [];
  constructor(dir) {
    this.root = (0, import_node_path.resolve)(dir);
    const srcDir = (0, import_node_path.join)(this.root, "src");
    const sets = listDirs(srcDir);
    sets.sort((a, b) => a === "main" ? -1 : b === "main" ? 1 : a.localeCompare(b));
    for (const set of sets) {
      const res = (0, import_node_path.join)(srcDir, set, "resources");
      if ((0, import_node_fs.existsSync)(res)) this.resourceRoots.push(res);
      for (const lang of ["java", "kotlin", "scala", "groovy"]) {
        const code = (0, import_node_path.join)(srcDir, set, lang);
        if ((0, import_node_fs.existsSync)(code)) this.codeRoots.push(code);
      }
    }
    if ((0, import_node_fs.existsSync)((0, import_node_path.join)(this.root, "fabric.mod.json"))) this.resourceRoots.push(this.root);
    if ((0, import_node_fs.existsSync)((0, import_node_path.join)(this.root, "fabric.mod.json"))) this.codeRoots.push(this.root);
  }
  readResource(rel) {
    const r = normalizeRel(rel);
    if (isUnsafeResourcePath(r)) return void 0;
    for (const root of this.resourceRoots) {
      const full = (0, import_node_path.join)(root, r);
      if (inside(root, full) && existsExact(root, r, true)) {
        return { path: posix((0, import_node_path.relative)(this.root, full)), data: (0, import_node_fs.readFileSync)(full) };
      }
    }
    return void 0;
  }
  hasResource(rel) {
    const r = normalizeRel(rel);
    if (isUnsafeResourcePath(r)) return false;
    return this.resourceRoots.some((root) => inside(root, (0, import_node_path.join)(root, r)) && existsExact(root, r, true));
  }
  listResources(prefix) {
    const out = /* @__PURE__ */ new Set();
    for (const root of this.resourceRoots) {
      const files = [];
      walk((0, import_node_path.join)(root, prefix), `${prefix}/`, files);
      files.forEach((f) => out.add(f));
    }
    return [...out].sort();
  }
  hasClass(name) {
    const rel = name.split("$")[0].replace(/\./g, "/").replace(/^\/+/, "");
    for (const root of this.codeRoots) {
      for (const ext of [...CODE_EXTS, ".class"]) {
        if (existsExact(root, rel + ext, true)) return true;
      }
    }
    return false;
  }
};
var JarSource = class {
  constructor(zip) {
    this.zip = zip;
  }
  zip;
  kind = "jar";
  readResource(rel) {
    const r = normalizeRel(rel);
    if (isUnsafeResourcePath(r)) return void 0;
    const data = this.zip.read(r);
    return data ? { path: r, data } : void 0;
  }
  hasResource(rel) {
    const r = normalizeRel(rel);
    return !isUnsafeResourcePath(r) && this.zip.has(r);
  }
  listResources(prefix) {
    const p = `${prefix}/`;
    return this.zip.names().filter((n) => n.startsWith(p) && !n.endsWith("/"));
  }
  hasClass(name) {
    return this.zip.has(`${name.replace(/\./g, "/").replace(/^\/+/, "")}.class`);
  }
};

// src/checks.ts
var ID_RE = /^[a-z][a-z0-9_-]{1,63}$/;
var ENVIRONMENTS = ["*", "client", "server"];
var DEP_SECTIONS = ["depends", "recommends", "suggests", "breaks", "conflicts"];
var CODE_LANG_NOTE = "Kotlin/Scala sources are matched by file name only.";
var VERSION_PART = "(?:\\*|[xX]|\\d+(?:\\.(?:\\d+|[xX*]))*(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?)";
var COMPARATOR_RE = new RegExp(`^(?:>=|<=|>|<|=|\\^|~)?${VERSION_PART}$`);
var SEMVER_RE = /^\d+(?:\.\d+)*(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
function isValidPredicate(s) {
  const t = s.trim();
  if (!t) return false;
  return t.split(/\s+/).every((part) => COMPARATOR_RE.test(part));
}
function runChecks(src) {
  const out = [];
  const ctx = {
    src,
    add: (id, severity, message, hint, file2) => out.push({ id, severity, message, hint, ...file2 ? { file: file2 } : {} })
  };
  const res = src.readResource("fabric.mod.json");
  if (!res) {
    ctx.add(
      "fmj-missing",
      "error",
      "fabric.mod.json was not found.",
      src.kind === "directory" ? "Create src/main/resources/fabric.mod.json, or pass the folder that contains it." : "Make sure the jar is a Fabric mod and fabric.mod.json is at the jar root."
    );
    return out;
  }
  const file = res.path;
  const parsed = parseJson(res.data.toString("utf8"));
  if (!parsed.ok) {
    ctx.add("fmj-parse", "error", `fabric.mod.json is not valid JSON: ${parsed.error}`, "Fix the syntax error reported above.", file);
    return out;
  }
  if (parsed.lenient) {
    ctx.add(
      "fmj-nonstandard-json",
      "warning",
      "fabric.mod.json uses comments or trailing commas, which are not standard JSON.",
      "Remove comments and trailing commas; other tools (mod hosts, launchers) may reject the file.",
      file
    );
  }
  if (!isObject(parsed.value)) {
    ctx.add("fmj-parse", "error", "fabric.mod.json must contain a JSON object.", "Wrap the contents in { ... }.", file);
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
function checkRequired(ctx, fmj, file) {
  for (const key of ["schemaVersion", "id", "version"]) {
    const v = fmj[key];
    if (v === void 0 || v === null) {
      ctx.add("fmj-required", "error", `Required field "${key}" is missing.`, `Add "${key}" to fabric.mod.json.`, file);
    }
  }
  const sv = fmj.schemaVersion;
  if (sv !== void 0 && sv !== null) {
    if (typeof sv !== "number") {
      ctx.add("fmj-field-type", "error", '"schemaVersion" must be a number.', 'Use "schemaVersion": 1.', file);
    } else if (sv !== 1) {
      ctx.add("fmj-schema-version", "warning", `"schemaVersion" is ${sv}; Fabric Loader currently understands 1.`, 'Use "schemaVersion": 1.', file);
    }
  }
  for (const key of ["id", "version"]) {
    const v = fmj[key];
    if (v !== void 0 && v !== null && typeof v !== "string") {
      ctx.add("fmj-field-type", "error", `"${key}" must be a string.`, `Quote the value of "${key}".`, file);
    }
  }
}
function checkId(ctx, fmj, file) {
  const ids = [["id", fmj.id]];
  if (Array.isArray(fmj.provides)) fmj.provides.forEach((p) => ids.push(["provides", p]));
  for (const [key, id] of ids) {
    if (typeof id !== "string") continue;
    if (!ID_RE.test(id)) {
      const lower = id.toLowerCase().replace(/[^a-z0-9_-]/g, "_");
      ctx.add(
        "id-format",
        "error",
        `"${key}" value "${id}" is not a valid mod id (2-64 chars, starts with a lowercase letter, then a-z 0-9 _ -).`,
        `Use something like "${/^[a-z]/.test(lower) ? lower : `mod_${lower}`}".`,
        file
      );
    }
  }
}
function checkVersion(ctx, fmj, file) {
  const v = fmj.version;
  if (typeof v !== "string") return;
  if (v.includes("${")) {
    if (ctx.src.kind === "jar") {
      ctx.add(
        "version-placeholder",
        "error",
        `"version" is still the unexpanded placeholder "${v}".`,
        "Make sure processResources expands ${version} (inputs.property + filesMatching) before building the release jar.",
        file
      );
    }
    return;
  }
  if (!SEMVER_RE.test(v)) {
    ctx.add(
      "version-format",
      "warning",
      `"version" "${v}" is not a semantic version.`,
      "Use MAJOR.MINOR.PATCH, optionally with -prerelease or +build (for example 1.2.3).",
      file
    );
  }
  if (ctx.src.kind === "jar") {
    for (const key of ["name", "description"]) {
      const s = fmj[key];
      if (typeof s === "string" && s.includes("${")) {
        ctx.add("placeholder-unexpanded", "warning", `"${key}" contains an unexpanded placeholder.`, "Expand the placeholder in processResources or remove it.", file);
      }
    }
  }
}
function checkLicense(ctx, fmj, file) {
  const l = fmj.license;
  const ok = typeof l === "string" && l.trim() !== "" || Array.isArray(l) && l.length > 0 && l.every((x) => typeof x === "string" && x.trim() !== "");
  if (!ok) {
    ctx.add("license-missing", "warning", 'No "license" is declared.', 'Add "license": "MIT" (or your SPDX identifier).', file);
  }
}
function checkEnvironment(ctx, fmj, file) {
  const e = fmj.environment;
  if (e === void 0) return;
  if (typeof e !== "string" || !ENVIRONMENTS.includes(e)) {
    ctx.add("environment-invalid", "error", `"environment" must be one of ${ENVIRONMENTS.map((x) => `"${x}"`).join(", ")}.`, 'Use "*", "client" or "server".', file);
  }
}
function checkEntrypoints(ctx, fmj, file) {
  const eps = fmj.entrypoints;
  if (eps === void 0) return;
  if (!isObject(eps)) {
    ctx.add("entrypoint-format", "error", '"entrypoints" must be an object mapping entrypoint types to arrays.', 'Use "entrypoints": { "main": ["com.example.Mod"] }.', file);
    return;
  }
  for (const [type, list] of Object.entries(eps)) {
    if (!Array.isArray(list)) {
      ctx.add("entrypoint-format", "error", `Entrypoint "${type}" must be an array.`, `Use "${type}": ["com.example.Entry"].`, file);
      continue;
    }
    for (const item of list) {
      let value = item;
      let adapter = "default";
      if (isObject(item)) {
        value = item.value;
        if (typeof item.adapter === "string") adapter = item.adapter;
      }
      if (typeof value !== "string" || value.trim() === "") {
        ctx.add("entrypoint-format", "error", `Entrypoint "${type}" has an entry without a string value.`, 'Use a class name or an object { "value": "...", "adapter": "..." }.', file);
        continue;
      }
      const cls = value.split("::")[0];
      if (!/^[\w$]+(\.[\w$]+)*$/.test(cls)) {
        ctx.add("entrypoint-format", "error", `Entrypoint "${value}" is not a valid class reference.`, "Use a fully qualified class name, optionally followed by ::member.", file);
        continue;
      }
      if (!ctx.src.hasClass(cls)) {
        const looseSource = ctx.src.kind === "directory" && adapter !== "default";
        ctx.add(
          "entrypoint-class-missing",
          looseSource ? "warning" : "error",
          `Entrypoint "${type}" class ${cls} was not found${ctx.src.kind === "jar" ? " in the jar" : " in the sources"}.`,
          ctx.src.kind === "jar" ? "Check the package name and that the class is included in the jar." : `Check the package name and the file location. ${CODE_LANG_NOTE}`,
          file
        );
      }
    }
  }
}
function checkMixins(ctx, fmj, file) {
  const m = fmj.mixins;
  if (m === void 0) return;
  if (!Array.isArray(m)) {
    ctx.add("mixin-entry-format", "error", '"mixins" must be an array.', 'Use "mixins": ["mymod.mixins.json"].', file);
    return;
  }
  const seen = /* @__PURE__ */ new Set();
  for (const item of m) {
    let cfg = item;
    if (isObject(item)) {
      cfg = item.config;
      const env = item.environment;
      if (env !== void 0 && (typeof env !== "string" || !ENVIRONMENTS.includes(env))) {
        ctx.add("environment-invalid", "error", `Mixin entry environment "${String(env)}" is invalid.`, 'Use "*", "client" or "server".', file);
      }
    }
    if (typeof cfg !== "string" || cfg.trim() === "") {
      ctx.add("mixin-entry-format", "error", 'A "mixins" entry must be a file name or { "config": "...", "environment": "..." }.', "Fix the entry.", file);
      continue;
    }
    if (seen.has(cfg)) {
      ctx.add("mixin-duplicate", "warning", `Mixin config "${cfg}" is listed more than once.`, "Remove the duplicate entry.", file);
      continue;
    }
    seen.add(cfg);
    checkMixinConfig(ctx, cfg, file);
  }
}
function badPath(ctx, what, p, file) {
  if (!isUnsafeResourcePath(p)) return false;
  ctx.add("resource-path-invalid", "error", `${what} "${p}" points outside the project resources.`, 'Use a path relative to the resources root without ".." segments or drive letters.', file);
  return true;
}
function checkMixinConfig(ctx, name, fmjFile) {
  if (badPath(ctx, "Mixin config", name, fmjFile)) return;
  const res = ctx.src.readResource(name);
  if (!res) {
    ctx.add("mixin-config-missing", "error", `Mixin config "${name}" is referenced but does not exist.`, `Create ${name} next to fabric.mod.json or fix the name.`, fmjFile);
    return;
  }
  const file = res.path;
  const parsed = parseJson(res.data.toString("utf8"));
  if (!parsed.ok || !isObject(parsed.value)) {
    ctx.add("mixin-parse", "error", `Mixin config "${name}" is not a valid JSON object.`, "Fix the JSON syntax.", file);
    return;
  }
  const cfg = parsed.value;
  const pkg = cfg.package;
  if (typeof pkg !== "string" || pkg.trim() === "") {
    ctx.add("mixin-package", "error", `Mixin config "${name}" has no "package".`, 'Add "package": "com.example.mymod.mixin".', file);
  }
  const level = cfg.compatibilityLevel;
  if (level === void 0) {
    ctx.add("mixin-compat-level", "warning", `Mixin config "${name}" does not set "compatibilityLevel".`, 'Add "compatibilityLevel": "JAVA_21" (match your target Java version).', file);
  } else if (typeof level !== "string" || !/^JAVA_\d+$/.test(level)) {
    ctx.add("mixin-compat-level", "error", `Mixin config "${name}" has an invalid "compatibilityLevel".`, 'Use a value such as "JAVA_17" or "JAVA_21".', file);
  }
  const refmap = cfg.refmap;
  if (ctx.src.kind === "jar" && typeof refmap === "string" && !isUnsafeResourcePath(refmap) && !ctx.src.hasResource(refmap)) {
    ctx.add("mixin-refmap", "warning", `Refmap "${refmap}" of "${name}" is missing from the jar.`, "Make sure the annotation processor ran and the refmap is packaged.", file);
  }
  const listed = /* @__PURE__ */ new Set();
  for (const key of ["mixins", "client", "server"]) {
    const arr = cfg[key];
    if (arr === void 0) continue;
    if (!Array.isArray(arr) || arr.some((x) => typeof x !== "string")) {
      ctx.add("mixin-parse", "error", `"${key}" in "${name}" must be an array of class names.`, "Fix the array.", file);
      continue;
    }
    for (const cls of arr) {
      if (listed.has(cls)) {
        ctx.add("mixin-duplicate", "warning", `Mixin class "${cls}" is listed more than once in "${name}".`, "Remove the duplicate entry.", file);
        continue;
      }
      listed.add(cls);
      if (typeof pkg === "string" && pkg.trim() !== "" && !ctx.src.hasClass(`${pkg}.${cls}`)) {
        ctx.add(
          "mixin-class-missing",
          "error",
          `Mixin class ${pkg}.${cls} listed in "${name}" does not exist.`,
          "Create the class, fix the name, or remove it from the config.",
          file
        );
      }
    }
  }
}
function checkAccessWidener(ctx, fmj, file) {
  const aw = fmj.accessWidener;
  if (aw === void 0) return;
  if (typeof aw !== "string" || aw.trim() === "") {
    ctx.add("accesswidener-missing", "error", '"accessWidener" must be a file name.', 'Use "accessWidener": "mymod.accesswidener".', file);
    return;
  }
  if (badPath(ctx, "Access widener", aw, file)) return;
  const res = ctx.src.readResource(aw);
  if (!res) {
    ctx.add("accesswidener-missing", "error", `Access widener "${aw}" does not exist.`, `Create ${aw} or remove "accessWidener".`, file);
    return;
  }
  const text = res.data.toString("utf8").replace(/^﻿/, "");
  const header = text.split(/\r?\n/).map((l) => l.replace(/#.*$/, "").trim()).find((l) => l !== "");
  if (header === void 0 || !/^accessWidener\s+v[12]\s+(named|intermediary)$/.test(header)) {
    ctx.add(
      "accesswidener-header",
      "error",
      `Access widener "${aw}" has an invalid header${header ? ` ("${header}")` : ""}.`,
      'The first line must be "accessWidener v2 named" (or v1, or intermediary).',
      res.path
    );
  }
}
function checkIcon(ctx, fmj, file) {
  const icon = fmj.icon;
  if (icon === void 0) {
    ctx.add("icon-undeclared", "info", 'No "icon" is declared.', 'Add "icon": "assets/<modid>/icon.png" so launchers and mod menus can show it.', file);
    return;
  }
  const paths = [];
  if (typeof icon === "string") paths.push(icon);
  else if (isObject(icon) && Object.values(icon).every((p) => typeof p === "string")) {
    paths.push(...Object.values(icon));
  } else {
    ctx.add("icon-format", "error", '"icon" must be a path or an object mapping sizes to paths.', 'Use "icon": "assets/mymod/icon.png".', file);
    return;
  }
  for (const p of paths) {
    if (badPath(ctx, "Icon", p, file)) continue;
    if (!ctx.src.hasResource(p)) {
      ctx.add("icon-missing", "error", `Icon "${p}" does not exist.`, "Add the file under resources or fix the path.", file);
    }
  }
}
function checkDependencies(ctx, fmj, file) {
  for (const section of DEP_SECTIONS) {
    const deps = fmj[section];
    if (deps === void 0) continue;
    if (!isObject(deps)) {
      ctx.add("dependency-format", "error", `"${section}" must be an object mapping mod ids to version predicates.`, `Use "${section}": { "fabricloader": ">=0.15" }.`, file);
      continue;
    }
    for (const [dep, value] of Object.entries(deps)) {
      const preds = typeof value === "string" ? [value] : Array.isArray(value) ? value : null;
      if (!preds || preds.length === 0 || preds.some((p) => typeof p !== "string")) {
        ctx.add("dependency-format", "error", `"${section}" entry "${dep}" must be a version predicate string or an array of strings.`, 'Use ">=1.0.0", "*", or ["1.x", "2.x"].', file);
        continue;
      }
      for (const p of preds) {
        if (p.includes("${")) continue;
        if (!isValidPredicate(p)) {
          ctx.add(
            "dependency-predicate",
            "error",
            `"${section}" entry "${dep}" has an invalid version predicate "${p}".`,
            /\|\|/.test(p) ? 'Fabric has no "||"; use an array for alternatives, e.g. ["1.x", "2.x"].' : 'Use comparators like ">=1.2.3", "~1.2", "^1", "1.2.x" or "*"; separate ANDed ones with spaces.',
            file
          );
        }
      }
    }
  }
}
function checkNestedJars(ctx, fmj, file) {
  const jars = fmj.jars;
  if (!Array.isArray(jars) || ctx.src.kind !== "jar") return;
  for (const j of jars) {
    const f = isObject(j) ? j.file : void 0;
    if (typeof f === "string" && !ctx.src.hasResource(f)) {
      ctx.add("jar-nested-missing", "error", `Nested jar "${f}" is listed in "jars" but is not in the jar.`, "Make sure the include/jarJar step ran.", file);
    }
  }
}
function checkLang(ctx) {
  for (const rel of ctx.src.listResources("assets")) {
    if (!/^assets\/[^/]+\/lang\/[^/]+\.json$/.test(rel)) continue;
    const res = ctx.src.readResource(rel);
    if (!res) continue;
    const parsed = parseJson(res.data.toString("utf8"));
    if (!parsed.ok) {
      ctx.add("lang-parse", "error", `Language file is not valid JSON: ${parsed.error}`, "Fix the syntax error (often a missing comma or quote).", res.path);
    } else if (!isObject(parsed.value)) {
      ctx.add("lang-parse", "error", "Language file must contain a JSON object of translation keys.", "Wrap the entries in { ... }.", res.path);
    }
  }
}

// src/zip.ts
var import_node_zlib = require("zlib");
var ZipError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "ZipError";
  }
};
var MAX_ENTRY_BYTES = 32 * 1024 * 1024;
var MAX_TOTAL_BYTES = 256 * 1024 * 1024;
var MAX_ENTRIES = 2e4;
var ZipReader = class {
  constructor(buf) {
    this.buf = buf;
    try {
      this.parse();
    } catch (e) {
      throw e instanceof ZipError ? e : new ZipError("corrupt zip structure");
    }
  }
  buf;
  entries = /* @__PURE__ */ new Map();
  inflated = 0;
  parse() {
    const buf = this.buf;
    const min = Math.max(0, buf.length - 22 - 65535);
    let eocd = -1;
    for (let i = buf.length - 22; i >= min; i--) {
      if (buf.readUInt32LE(i) === 101010256) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new ZipError("not a zip file (end of central directory not found)");
    const count = buf.readUInt16LE(eocd + 10);
    const cdSize = buf.readUInt32LE(eocd + 12);
    const cdOffset = buf.readUInt32LE(eocd + 16);
    if (count === 65535 || cdSize === 4294967295 || cdOffset === 4294967295) {
      throw new ZipError("zip64 archives are not supported");
    }
    if (count > MAX_ENTRIES) throw new ZipError(`too many entries (${count})`);
    let p = cdOffset;
    for (let i = 0; i < count; i++) {
      if (p + 46 > buf.length || buf.readUInt32LE(p) !== 33639248) {
        throw new ZipError("corrupt central directory");
      }
      const method = buf.readUInt16LE(p + 10);
      const compressedSize = buf.readUInt32LE(p + 20);
      const size = buf.readUInt32LE(p + 24);
      const nameLen = buf.readUInt16LE(p + 28);
      const extraLen = buf.readUInt16LE(p + 30);
      const commentLen = buf.readUInt16LE(p + 32);
      const offset = buf.readUInt32LE(p + 42);
      const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
      this.entries.set(name, { name, method, compressedSize, size, offset });
      p += 46 + nameLen + extraLen + commentLen;
    }
  }
  names() {
    return [...this.entries.keys()];
  }
  has(name) {
    return this.entries.has(name);
  }
  /** Returns the uncompressed bytes of an entry, or undefined if it does not exist. */
  read(name) {
    try {
      return this.readEntry(name);
    } catch (err) {
      throw err instanceof ZipError ? err : new ZipError(`cannot read ${name}`);
    }
  }
  readEntry(name) {
    const e = this.entries.get(name);
    if (!e) return void 0;
    const buf = this.buf;
    if (e.offset + 30 > buf.length || buf.readUInt32LE(e.offset) !== 67324752) {
      throw new ZipError(`corrupt local header for ${name}`);
    }
    const start = e.offset + 30 + buf.readUInt16LE(e.offset + 26) + buf.readUInt16LE(e.offset + 28);
    const raw = buf.subarray(start, start + e.compressedSize);
    if (e.method === 0) return this.account(name, Buffer.from(raw));
    if (e.method === 8) {
      try {
        return this.account(name, (0, import_node_zlib.inflateRawSync)(raw, { maxOutputLength: MAX_ENTRY_BYTES }));
      } catch {
        throw new ZipError(`cannot inflate ${name}`);
      }
    }
    throw new ZipError(`unsupported compression method ${e.method} for ${name}`);
  }
  account(name, data) {
    if (data.length > MAX_ENTRY_BYTES) throw new ZipError(`${name} is too large`);
    this.inflated += data.length;
    if (this.inflated > MAX_TOTAL_BYTES) throw new ZipError("archive expands to too much data");
    return data;
  }
};

// src/lint.ts
function finish(target, kind, all, opts) {
  const disabled = new Set(opts.disable ?? []);
  const diagnostics = all.filter((d) => !disabled.has(d.id));
  const counts = { error: 0, warning: 0, info: 0 };
  for (const d of diagnostics) counts[d.severity]++;
  return { target, kind, diagnostics, counts };
}
function lintSource(src, target, opts = {}) {
  return finish(target, src.kind, runChecks(src), opts);
}
function lint(target, opts = {}) {
  if (!(0, import_node_fs2.existsSync)(target)) {
    return finish(target, "directory", [
      { id: "target-missing", severity: "error", message: `"${target}" does not exist.`, hint: "Pass a project folder or a .jar file." }
    ], opts);
  }
  if ((0, import_node_fs2.statSync)(target).isDirectory()) {
    return lintSource(new DirSource(target), target, opts);
  }
  try {
    return lintSource(new JarSource(new ZipReader((0, import_node_fs2.readFileSync)(target))), target, opts);
  } catch (e) {
    {
      const msg = e instanceof ZipError ? e.message : "file could not be read";
      return finish(target, "jar", [
        { id: "jar-unreadable", severity: "error", message: `Cannot read "${target}" as a jar: ${msg}.`, hint: "Make sure the file is a complete, unencrypted .jar built by Gradle." }
      ], opts);
    }
  }
}

// src/format.ts
var import_node_path2 = require("path");
function summarize(results) {
  const s = { errors: 0, warnings: 0, infos: 0 };
  for (const r of results) {
    s.errors += r.counts.error;
    s.warnings += r.counts.warning;
    s.infos += r.counts.info;
  }
  return s;
}
function formatText(results) {
  const lines = [];
  for (const r of results) {
    lines.push(`${r.target} (${r.kind})`);
    if (r.diagnostics.length === 0) lines.push("  no problems found");
    for (const d of r.diagnostics) {
      lines.push(`  ${d.severity.padEnd(7)} ${d.id}  ${d.message}`);
      if (d.file) lines.push(`          in ${d.file}`);
      lines.push(`          fix: ${d.hint}`);
    }
    lines.push("");
  }
  const s = summarize(results);
  lines.push(`${s.errors} error(s), ${s.warnings} warning(s), ${s.infos} note(s)`);
  return lines.join("\n") + "\n";
}
function formatJson(results) {
  const s = summarize(results);
  return JSON.stringify({ results, summary: s }, null, 2) + "\n";
}
function escData(s) {
  return s.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
}
function escProp(s) {
  return escData(s).replace(/:/g, "%3A").replace(/,/g, "%2C");
}
var LEVEL = { error: "error", warning: "warning", info: "notice" };
function formatGithub(results, cwd = process.cwd()) {
  const lines = [];
  for (const r of results) {
    const rel = (0, import_node_path2.relative)(cwd, r.target).split(import_node_path2.sep).join("/") || ".";
    for (const d of r.diagnostics) {
      let file;
      if (r.kind === "jar") file = rel;
      else file = d.file ? import_node_path2.posix.normalize(import_node_path2.posix.join(rel, d.file)) : rel;
      const msg = `${d.message} Fix: ${d.hint}`;
      lines.push(`::${LEVEL[d.severity]} file=${escProp(file)},title=${escProp(d.id)}::${escData(msg)}`);
    }
  }
  return lines.length ? lines.join("\n") + "\n" : "";
}

// src/run.ts
function run(opts) {
  const results = opts.paths.map((p) => lint(p, { disable: opts.disable ?? [] }));
  const format = opts.format ?? "text";
  const output = format === "json" ? formatJson(results) : format === "github" ? formatGithub(results, opts.cwd) : formatText(results);
  const s = summarize(results);
  const max = opts.maxWarnings ?? Infinity;
  const exitCode = s.errors > 0 || s.warnings > max ? 1 : 0;
  return { results, output, exitCode };
}

// src/actionRun.ts
function runAction(env, cwd = process.cwd()) {
  const paths = (env.INPUT_PATH ?? ".").split(/\r?\n/).map((s2) => s2.trim()).filter(Boolean);
  const failOnWarnings = (env["INPUT_FAIL-ON-WARNINGS"] ?? "").trim().toLowerCase() === "true";
  const outcome = run({
    paths: paths.length ? paths : ["."],
    format: "github",
    cwd,
    ...failOnWarnings ? { maxWarnings: 0 } : {}
  });
  const s = summarize(outcome.results);
  let stdout = outcome.output;
  stdout += `fabric-mod-lint: ${s.errors} error(s), ${s.warnings} warning(s), ${s.infos} note(s)
`;
  if (outcome.exitCode === 1) {
    stdout += `::error title=fabric-mod-lint::Lint failed${failOnWarnings ? " (warnings are treated as failures)" : ""}.
`;
  }
  return { stdout, exitCode: outcome.exitCode };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  DirSource,
  ID_RE,
  JarSource,
  ZipError,
  ZipReader,
  formatGithub,
  formatJson,
  formatText,
  isValidPredicate,
  lint,
  lintSource,
  parseJson,
  run,
  runAction,
  runChecks,
  summarize
});
