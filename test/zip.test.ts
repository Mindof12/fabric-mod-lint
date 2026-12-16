import { describe, expect, it } from 'vitest';
import { ZipError, ZipReader } from '../src/zip.js';
import { createZip } from './helpers.js';

describe('ZipReader', () => {
  it('reads deflated entries', () => {
    const z = new ZipReader(createZip({ 'a.txt': 'hello '.repeat(100), 'dir/b.txt': 'b' }));
    expect(z.names()).toEqual(['a.txt', 'dir/b.txt']);
    expect(z.read('a.txt')!.toString()).toBe('hello '.repeat(100));
  });
  it('reads stored entries', () => {
    const z = new ZipReader(createZip({ 'a.txt': 'stored' }, { store: true }));
    expect(z.read('a.txt')!.toString()).toBe('stored');
  });
  it('returns undefined for missing entries', () => {
    const z = new ZipReader(createZip({ 'a.txt': 'x' }));
    expect(z.has('b')).toBe(false);
    expect(z.read('b')).toBeUndefined();
  });
  it('rejects non-zip data', () => {
    expect(() => new ZipReader(Buffer.from('definitely not a zip file at all'))).toThrow(ZipError);
  });
  it('rejects a truncated central directory', () => {
    const buf = createZip({ 'a.txt': 'x' });
    const bad = Buffer.from(buf);
    bad.writeUInt32LE(0, bad.length - 22 + 16); // central directory offset -> 0 (local header)
    expect(() => new ZipReader(bad)).toThrow(ZipError);
  });
  it('handles an empty archive', () => {
    expect(new ZipReader(createZip({})).names()).toEqual([]);
  });
});
