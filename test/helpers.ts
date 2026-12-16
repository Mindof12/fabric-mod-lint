import { deflateRawSync } from 'node:zlib';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Tiny zip writer used to build fixture jars in tests. */
export function createZip(files: Record<string, string | Buffer>, opts: { store?: boolean } = {}): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content);
    const method = opts.store ? 0 : 8;
    const comp = opts.store ? data : deflateRawSync(data);
    const nameBuf = Buffer.from(name);
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    locals.push(lh, nameBuf, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(method, 10);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nameBuf);
    offset += lh.length + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  const n = Object.keys(files).length;
  eocd.writeUInt16LE(n, 8);
  eocd.writeUInt16LE(n, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

const dirs: string[] = [];

export function tmp(): string {
  const d = mkdtempSync(join(tmpdir(), 'fml-'));
  dirs.push(d);
  return d;
}

export function cleanup(): void {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
}

export function writeTree(root: string, files: Record<string, string | Buffer>): void {
  for (const [rel, content] of Object.entries(files)) {
    const full = join(root, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
}

export function fmj(over: Record<string, unknown> = {}): string {
  const base: Record<string, unknown> = {
    schemaVersion: 1,
    id: 'examplemod',
    version: '1.0.0',
    name: 'Example',
    license: 'MIT',
    icon: 'assets/examplemod/icon.png',
    environment: '*',
    entrypoints: { main: ['com.example.ExampleMod'] },
    mixins: ['examplemod.mixins.json'],
    depends: { fabricloader: '>=0.15.0', minecraft: '~1.21' },
  };
  for (const [k, v] of Object.entries(over)) {
    if (v === undefined) delete base[k];
    else base[k] = v;
  }
  return JSON.stringify(base, null, 2);
}

export const MIXIN_CFG = JSON.stringify({
  required: true,
  package: 'com.example.mixin',
  compatibilityLevel: 'JAVA_21',
  mixins: ['FooMixin'],
  client: ['ClientMixin'],
});

/** A clean project as a source tree. */
export function goodSource(): Record<string, string> {
  return {
    'src/main/resources/fabric.mod.json': fmj(),
    'src/main/resources/examplemod.mixins.json': MIXIN_CFG,
    'src/main/resources/assets/examplemod/icon.png': 'png',
    'src/main/resources/assets/examplemod/lang/en_us.json': '{"a":"b"}',
    'src/main/java/com/example/ExampleMod.java': 'class ExampleMod {}',
    'src/main/java/com/example/mixin/FooMixin.java': 'class FooMixin {}',
    'src/main/java/com/example/mixin/ClientMixin.java': 'class ClientMixin {}',
  };
}

/** A clean built jar's entries. */
export function goodJar(): Record<string, string> {
  return {
    'fabric.mod.json': fmj(),
    'examplemod.mixins.json': MIXIN_CFG,
    'assets/examplemod/icon.png': 'png',
    'assets/examplemod/lang/en_us.json': '{"a":"b"}',
    'com/example/ExampleMod.class': 'x',
    'com/example/mixin/FooMixin.class': 'x',
    'com/example/mixin/ClientMixin.class': 'x',
  };
}
