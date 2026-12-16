import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { ProjectSource, Resource } from './types.js';
import { ZipReader } from './zip.js';

const posix = (p: string): string => p.split(sep).join('/');
const CODE_EXTS = ['.java', '.kt', '.scala', '.groovy'];

function listDirs(dir: string): string[] {
  try {
    return readdirSync(dir)
      .filter((n) => statSync(join(dir, n)).isDirectory())
      .sort();
  } catch {
    return [];
  }
}

function walk(dir: string, base: string, out: string[]): void {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const n of names.sort()) {
    const full = join(dir, n);
    if (statSync(full).isDirectory()) walk(full, `${base}${n}/`, out);
    else out.push(`${base}${n}`);
  }
}

function normalizeRel(rel: string): string {
  return rel.replace(/\\/g, '/').replace(/^\/+/, '');
}

/** True if a resource reference could escape the resource root (".." segments, drive letters, NUL). */
export function isUnsafeResourcePath(rel: string): boolean {
  const r = rel.replace(/\\/g, '/');
  if (r.includes('\0') || /^[a-zA-Z]:/.test(r)) return true;
  return r.split('/').some((seg) => seg === '..');
}

function inside(root: string, full: string): boolean {
  const rel = relative(root, full);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

/** Case-sensitive existence check (the file system itself may be case-insensitive). */
function existsExact(root: string, relPosix: string, wantFile: boolean): boolean {
  let cur = root;
  const segs = relPosix.split('/').filter((x) => x !== '' && x !== '.');
  if (segs.length === 0) return false;
  for (let i = 0; i < segs.length; i++) {
    let names: string[];
    try {
      names = readdirSync(cur);
    } catch {
      return false;
    }
    if (!names.includes(segs[i]!)) return false;
    cur = join(cur, segs[i]!);
  }
  try {
    const st = statSync(cur);
    return wantFile ? st.isFile() : st.isDirectory();
  } catch {
    return false;
  }
}

export class DirSource implements ProjectSource {
  readonly kind = 'directory' as const;
  private readonly root: string;
  private readonly resourceRoots: string[] = [];
  private readonly codeRoots: string[] = [];

  constructor(dir: string) {
    this.root = resolve(dir);
    const srcDir = join(this.root, 'src');
    const sets = listDirs(srcDir);
    // main first, so its files win
    sets.sort((a, b) => (a === 'main' ? -1 : b === 'main' ? 1 : a.localeCompare(b)));
    for (const set of sets) {
      const res = join(srcDir, set, 'resources');
      if (existsSync(res)) this.resourceRoots.push(res);
      for (const lang of ['java', 'kotlin', 'scala', 'groovy']) {
        const code = join(srcDir, set, lang);
        if (existsSync(code)) this.codeRoots.push(code);
      }
    }
    // An unpacked jar or a bare resources folder
    if (existsSync(join(this.root, 'fabric.mod.json'))) this.resourceRoots.push(this.root);
    // The project root only counts as a code root for an unpacked jar
    if (existsSync(join(this.root, 'fabric.mod.json'))) this.codeRoots.push(this.root);
  }

  readResource(rel: string): Resource | undefined {
    const r = normalizeRel(rel);
    if (isUnsafeResourcePath(r)) return undefined;
    for (const root of this.resourceRoots) {
      const full = join(root, r);
      if (inside(root, full) && existsExact(root, r, true)) {
        return { path: posix(relative(this.root, full)), data: readFileSync(full) };
      }
    }
    return undefined;
  }

  hasResource(rel: string): boolean {
    const r = normalizeRel(rel);
    if (isUnsafeResourcePath(r)) return false;
    return this.resourceRoots.some((root) => inside(root, join(root, r)) && existsExact(root, r, true));
  }

  listResources(prefix: string): string[] {
    const out = new Set<string>();
    for (const root of this.resourceRoots) {
      const files: string[] = [];
      walk(join(root, prefix), `${prefix}/`, files);
      files.forEach((f) => out.add(f));
    }
    return [...out].sort();
  }

  hasClass(name: string): boolean {
    const rel = name.split('$')[0]!.replace(/\./g, '/').replace(/^\/+/, '');
    for (const root of this.codeRoots) {
      for (const ext of [...CODE_EXTS, '.class']) {
        if (existsExact(root, rel + ext, true)) return true;
      }
    }
    return false;
  }
}

export class JarSource implements ProjectSource {
  readonly kind = 'jar' as const;
  constructor(private readonly zip: ZipReader) {}

  readResource(rel: string): Resource | undefined {
    const r = normalizeRel(rel);
    if (isUnsafeResourcePath(r)) return undefined;
    const data = this.zip.read(r);
    return data ? { path: r, data } : undefined;
  }

  hasResource(rel: string): boolean {
    const r = normalizeRel(rel);
    return !isUnsafeResourcePath(r) && this.zip.has(r);
  }

  listResources(prefix: string): string[] {
    const p = `${prefix}/`;
    return this.zip.names().filter((n) => n.startsWith(p) && !n.endsWith('/'));
  }

  hasClass(name: string): boolean {
    return this.zip.has(`${name.replace(/\./g, '/').replace(/^\/+/, '')}.class`);
  }
}
