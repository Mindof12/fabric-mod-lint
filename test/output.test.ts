import { afterAll, describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { cleanup, fmj, goodSource, tmp, writeTree } from './helpers.js';
import { main } from '../src/cli.js';
import { runAction } from '../src/actionRun.js';
import { formatGithub } from '../src/format.js';
import { lint } from '../src/lint.js';
import { run } from '../src/run.js';

afterAll(cleanup);

function proj(over: Record<string, string> = {}): string {
  const d = tmp();
  writeTree(d, { ...goodSource(), ...over });
  return d;
}
const FMJ = 'src/main/resources/fabric.mod.json';

function cli(args: string[]): { code: number; out: string; err: string } {
  let out = '';
  let err = '';
  const code = main(args, { out: (s) => (out += s), err: (s) => (err += s) });
  return { code, out, err };
}

describe('cli', () => {
  it('exit 0 for a clean project', () => {
    const r = cli([proj()]);
    expect(r.code).toBe(0);
    expect(r.out).toContain('no problems found');
  });
  it('exit 1 on errors, text shows id and fix hint', () => {
    const r = cli([proj({ [FMJ]: fmj({ environment: 'x' }) })]);
    expect(r.code).toBe(1);
    expect(r.out).toContain('environment-invalid');
    expect(r.out).toContain('fix:');
  });
  it('--json prints parseable json', () => {
    const r = cli(['--json', proj({ [FMJ]: fmj({ license: undefined }) })]);
    const j = JSON.parse(r.out);
    expect(j.summary).toEqual({ errors: 0, warnings: 1, infos: 0 });
    expect(j.results[0].diagnostics[0].id).toBe('license-missing');
    expect(r.code).toBe(0);
  });
  it('--max-warnings', () => {
    const p = proj({ [FMJ]: fmj({ license: undefined }) });
    expect(cli(['--max-warnings', '0', p]).code).toBe(1);
    expect(cli(['--max-warnings', '1', p]).code).toBe(0);
  });
  it('--disable', () => {
    const p = proj({ [FMJ]: fmj({ license: undefined }) });
    expect(cli(['--max-warnings', '0', '--disable', 'license-missing', p]).code).toBe(0);
  });
  it('usage errors exit 2', () => {
    expect(cli(['--nope']).code).toBe(2);
    expect(cli(['--format', 'xml']).code).toBe(2);
    expect(cli(['--max-warnings', 'x']).code).toBe(2);
    expect(cli(['--disable']).code).toBe(2);
  });
  it('help and version', () => {
    expect(cli(['--help']).out).toContain('Usage');
    expect(cli(['--version']).out).toMatch(/^\d+\.\d+\.\d+/);
  });
  it('several paths in one run', () => {
    const r = cli(['--json', proj(), proj({ [FMJ]: fmj({ environment: 'x' }) })]);
    expect(JSON.parse(r.out).results).toHaveLength(2);
    expect(r.code).toBe(1);
  });
});

describe('github format', () => {
  it('emits annotations with file paths relative to cwd', () => {
    const d = proj({ [FMJ]: fmj({ environment: 'x', license: undefined }) });
    const out = formatGithub([lint(d)], join(d, '..'));
    const lines = out.trim().split('\n');
    expect(lines.some((l) => l.startsWith('::error file=') && l.includes('title=environment-invalid'))).toBe(true);
    expect(lines.some((l) => l.startsWith('::warning '))).toBe(true);
    expect(out).toContain('src/main/resources/fabric.mod.json');
  });
  it('escapes special characters', () => {
    const out = formatGithub(
      [{ target: 'x', kind: 'jar', counts: { error: 1, warning: 0, info: 0 }, diagnostics: [{ id: 'a,b', severity: 'error', message: '50%\nnext', hint: 'h' }] }],
      '/',
    );
    expect(out).toContain('title=a%2Cb');
    expect(out).toContain('50%25%0Anext');
    expect(out.trim().split('\n')).toHaveLength(1);
  });
  it('--format github through the cli', () => {
    const r = cli(['--format', 'github', proj({ [FMJ]: fmj({ environment: 'x' }) })]);
    expect(r.out).toMatch(/^::error /);
  });
});

describe('run and action', () => {
  it('run reports exit code', () => {
    expect(run({ paths: [proj()] }).exitCode).toBe(0);
    expect(run({ paths: ['/nope/nope'] }).exitCode).toBe(1);
  });
  it('action fails on errors', () => {
    const o = runAction({ INPUT_PATH: proj({ [FMJ]: fmj({ environment: 'x' }) }) });
    expect(o.exitCode).toBe(1);
    expect(o.stdout).toContain('::error');
  });
  it('action: fail-on-warnings', () => {
    const p = proj({ [FMJ]: fmj({ license: undefined }) });
    expect(runAction({ INPUT_PATH: p }).exitCode).toBe(0);
    expect(runAction({ INPUT_PATH: p, 'INPUT_FAIL-ON-WARNINGS': 'true' }).exitCode).toBe(1);
  });
  it('action accepts several paths, one per line', () => {
    const o = runAction({ INPUT_PATH: `${proj()}\n${proj()}\n` });
    expect(o.exitCode).toBe(0);
    expect(o.stdout).toContain('0 error(s)');
  });
});
