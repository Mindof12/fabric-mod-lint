import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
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
    this.codeRoots.push(this.root);
  }

  readResource(rel: string): Resource | undefined {
    const r = normalizeRel(rel);
    for (const root of this.resourceRoots) {
      const full = join(root, r);
      if (existsSync(full) && statSync(full).isFile()) {
        return { path: posix(relative(this.root, full)), data: readFileSync(full) };
      }
    }
    return undefined;
  }

  hasResource(rel: string): boolean {
    const r = normalizeRel(rel);
    return this.resourceRoots.some((root) => {
      const full = join(root, r);
      return existsSync(full) && statSync(full).isFile();
    });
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
        if (existsSync(join(root, rel + ext))) return true;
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
    const data = this.zip.read(r);
    return data ? { path: r, data } : undefined;
  }

  hasResource(rel: string): boolean {
    return this.zip.has(normalizeRel(rel));
  }

  listResources(prefix: string): string[] {
    const p = `${prefix}/`;
    return this.zip.names().filter((n) => n.startsWith(p) && !n.endsWith('/'));
  }

  hasClass(name: string): boolean {
    return this.zip.has(`${name.replace(/\./g, '/').replace(/^\/+/, '')}.class`);
  }
}
