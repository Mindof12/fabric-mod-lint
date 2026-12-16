import { inflateRawSync } from 'node:zlib';

export class ZipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ZipError';
  }
}

interface Entry {
  name: string;
  method: number;
  compressedSize: number;
  size: number;
  offset: number;
}

const MAX_ENTRY_BYTES = 32 * 1024 * 1024;
const MAX_TOTAL_BYTES = 256 * 1024 * 1024;
const MAX_ENTRIES = 20000;

/** Minimal read-only zip reader (stored and deflate entries, no zip64, no encryption). */
export class ZipReader {
  private readonly entries = new Map<string, Entry>();

  private inflated = 0;

  constructor(private readonly buf: Buffer) {
    try {
      this.parse();
    } catch (e) {
      throw e instanceof ZipError ? e : new ZipError('corrupt zip structure');
    }
  }

  private parse(): void {
    const buf = this.buf;
    const min = Math.max(0, buf.length - 22 - 0xffff);
    let eocd = -1;
    for (let i = buf.length - 22; i >= min; i--) {
      if (buf.readUInt32LE(i) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new ZipError('not a zip file (end of central directory not found)');
    const count = buf.readUInt16LE(eocd + 10);
    const cdSize = buf.readUInt32LE(eocd + 12);
    const cdOffset = buf.readUInt32LE(eocd + 16);
    if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
      throw new ZipError('zip64 archives are not supported');
    }
    if (count > MAX_ENTRIES) throw new ZipError(`too many entries (${count})`);
    let p = cdOffset;
    for (let i = 0; i < count; i++) {
      if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) {
        throw new ZipError('corrupt central directory');
      }
      const method = buf.readUInt16LE(p + 10);
      const compressedSize = buf.readUInt32LE(p + 20);
      const size = buf.readUInt32LE(p + 24);
      const nameLen = buf.readUInt16LE(p + 28);
      const extraLen = buf.readUInt16LE(p + 30);
      const commentLen = buf.readUInt16LE(p + 32);
      const offset = buf.readUInt32LE(p + 42);
      const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
      this.entries.set(name, { name, method, compressedSize, size, offset });
      p += 46 + nameLen + extraLen + commentLen;
    }
  }

  names(): string[] {
    return [...this.entries.keys()];
  }

  has(name: string): boolean {
    return this.entries.has(name);
  }

  /** Returns the uncompressed bytes of an entry, or undefined if it does not exist. */
  read(name: string): Buffer | undefined {
    try {
      return this.readEntry(name);
    } catch (err) {
      throw err instanceof ZipError ? err : new ZipError(`cannot read ${name}`);
    }
  }

  private readEntry(name: string): Buffer | undefined {
    const e = this.entries.get(name);
    if (!e) return undefined;
    const buf = this.buf;
    if (e.offset + 30 > buf.length || buf.readUInt32LE(e.offset) !== 0x04034b50) {
      throw new ZipError(`corrupt local header for ${name}`);
    }
    const start = e.offset + 30 + buf.readUInt16LE(e.offset + 26) + buf.readUInt16LE(e.offset + 28);
    const raw = buf.subarray(start, start + e.compressedSize);
    if (e.method === 0) return this.account(name, Buffer.from(raw));
    if (e.method === 8) {
      try {
        return this.account(name, inflateRawSync(raw, { maxOutputLength: MAX_ENTRY_BYTES }));
      } catch {
        throw new ZipError(`cannot inflate ${name}`);
      }
    }
    throw new ZipError(`unsupported compression method ${e.method} for ${name}`);
  }

  private account(name: string, data: Buffer): Buffer {
    if (data.length > MAX_ENTRY_BYTES) throw new ZipError(`${name} is too large`);
    this.inflated += data.length;
    if (this.inflated > MAX_TOTAL_BYTES) throw new ZipError('archive expands to too much data');
    return data;
  }
}
