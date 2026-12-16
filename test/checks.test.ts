import { afterAll, describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { isValidPredicate } from '../src/checks.js';
import { lint } from '../src/lint.js';
import { cleanup, createZip, fmj, goodJar, goodSource, MIXIN_CFG, tmp, writeTree } from './helpers.js';

afterAll(cleanup);

function project(over: Record<string, string | null> = {}): string {
  const files: Record<string, string> = { ...goodSource() };
  for (const [k, v] of Object.entries(over)) {
    if (v === null) delete files[k];
    else files[k] = v;
  }
  const d = tmp();
  writeTree(d, files);
  return d;
}

function jar(over: Record<string, string | null> = {}): string {
  const files: Record<string, string> = { ...goodJar() };
  for (const [k, v] of Object.entries(over)) {
    if (v === null) delete files[k];
    else files[k] = v;
  }
  const f = join(tmp(), 'mod.jar');
  writeFileSync(f, createZip(files));
  return f;
}

const ids = (target: string): string[] => lint(target).diagnostics.map((d) => d.id);
const FMJ = 'src/main/resources/fabric.mod.json';
const MIX = 'src/main/resources/examplemod.mixins.json';

describe('clean projects', () => {
  it('source project has no problems', () => {
    expect(lint(project()).diagnostics).toEqual([]);
  });
  it('built jar has no problems', () => {
    expect(lint(jar()).diagnostics).toEqual([]);
  });
});

describe('fabric.mod.json', () => {
  it('fmj-missing', () => {
    expect(ids(project({ [FMJ]: null }))).toContain('fmj-missing');
    expect(ids(jar({ 'fabric.mod.json': null }))).toContain('fmj-missing');
  });
  it('fmj-parse', () => {
    expect(ids(project({ [FMJ]: '{ nope' }))).toEqual(['fmj-parse']);
    expect(ids(project({ [FMJ]: '[1]' }))).toEqual(['fmj-parse']);
  });
  it('lenient JSON gives a warning only', () => {
    const text = '{ // c\n "schemaVersion":1,"id":"examplemod","version":"1.0.0","license":"MIT","icon":"assets/examplemod/icon.png",}';
    expect(ids(project({ [FMJ]: text, [MIX]: MIXIN_CFG }))).toEqual(['fmj-nonstandard-json']);
  });
  it('fmj-required lists each missing field', () => {
    const d = lint(project({ [FMJ]: fmj({ schemaVersion: undefined, id: undefined, version: undefined, mixins: undefined }) }));
    expect(d.diagnostics.filter((x) => x.id === 'fmj-required')).toHaveLength(3);
  });
  it('fmj-field-type and schema version', () => {
    expect(ids(project({ [FMJ]: fmj({ version: 3 }) }))).toContain('fmj-field-type');
    expect(ids(project({ [FMJ]: fmj({ schemaVersion: '1' }) }))).toContain('fmj-field-type');
    expect(ids(project({ [FMJ]: fmj({ schemaVersion: 2 }) }))).toContain('fmj-schema-version');
  });
  it('id-format', () => {
    for (const bad of ['Example', 'a', '1abc', 'my mod', 'x'.repeat(65)]) {
      expect(ids(project({ [FMJ]: fmj({ id: bad }) }))).toContain('id-format');
    }
    expect(ids(project({ [FMJ]: fmj({ id: 'good_mod-2' }) }))).not.toContain('id-format');
    expect(ids(project({ [FMJ]: fmj({ provides: ['Bad Id'] }) }))).toContain('id-format');
  });
  it('version-placeholder only errors in a jar', () => {
    expect(ids(project({ [FMJ]: fmj({ version: '${version}' }) }))).toEqual([]);
    expect(ids(jar({ 'fabric.mod.json': fmj({ version: '${version}' }) }))).toEqual(['version-placeholder']);
  });
  it('version-format warns on non-semver', () => {
    expect(ids(project({ [FMJ]: fmj({ version: 'banana' }) }))).toEqual(['version-format']);
    expect(ids(project({ [FMJ]: fmj({ version: '1.2.3-beta.1+build.5' }) }))).toEqual([]);
  });
  it('placeholder-unexpanded in jar name', () => {
    expect(ids(jar({ 'fabric.mod.json': fmj({ name: '${name}' }) }))).toContain('placeholder-unexpanded');
  });
  it('license-missing', () => {
    expect(ids(project({ [FMJ]: fmj({ license: undefined }) }))).toEqual(['license-missing']);
    expect(ids(project({ [FMJ]: fmj({ license: ['MIT', 'Apache-2.0'] }) }))).toEqual([]);
    expect(ids(project({ [FMJ]: fmj({ license: [] }) }))).toEqual(['license-missing']);
  });
  it('environment-invalid', () => {
    expect(ids(project({ [FMJ]: fmj({ environment: 'both' }) }))).toEqual(['environment-invalid']);
    expect(ids(project({ [FMJ]: fmj({ environment: 'client' }) }))).toEqual([]);
  });
});

describe('entrypoints', () => {
  it('missing class in source and jar', () => {
    expect(ids(project({ 'src/main/java/com/example/ExampleMod.java': null }))).toEqual(['entrypoint-class-missing']);
    expect(ids(jar({ 'com/example/ExampleMod.class': null }))).toEqual(['entrypoint-class-missing']);
  });
  it('accepts ::member, objects and kotlin sources', () => {
    const f = fmj({
      entrypoints: {
        main: [{ value: 'com.example.ExampleMod::init', adapter: 'default' }, 'com.example.KtMod'],
      },
    });
    const d = project({ [FMJ]: f, 'src/main/kotlin/com/example/KtMod.kt': 'class KtMod' });
    expect(ids(d)).toEqual([]);
  });
  it('finds classes in src/client', () => {
    const f = fmj({ entrypoints: { client: ['com.example.ClientMod'] } });
    const d = project({ [FMJ]: f });
    writeTree(d, { 'src/client/java/com/example/ClientMod.java': 'x' });
    expect(ids(d)).toEqual([]);
  });
  it('non-default adapter only warns in source', () => {
    const f = fmj({ entrypoints: { main: [{ value: 'com.example.Nope', adapter: 'kotlin' }] } });
    const r = lint(project({ [FMJ]: f })).diagnostics;
    expect(r.map((x) => [x.id, x.severity])).toEqual([['entrypoint-class-missing', 'warning']]);
  });
  it('entrypoint-format', () => {
    expect(ids(project({ [FMJ]: fmj({ entrypoints: { main: 'com.example.ExampleMod' } }) }))).toContain('entrypoint-format');
    expect(ids(project({ [FMJ]: fmj({ entrypoints: { main: [42] } }) }))).toContain('entrypoint-format');
    expect(ids(project({ [FMJ]: fmj({ entrypoints: { main: ['not a class!'] } }) }))).toContain('entrypoint-format');
    expect(ids(project({ [FMJ]: fmj({ entrypoints: [] }) }))).toContain('entrypoint-format');
  });
});

describe('mixins', () => {
  it('mixin-config-missing', () => {
    expect(ids(project({ [MIX]: null }))).toEqual(['mixin-config-missing']);
    expect(ids(jar({ 'examplemod.mixins.json': null }))).toEqual(['mixin-config-missing']);
  });
  it('mixin-parse', () => {
    expect(ids(project({ [MIX]: '{ broken' }))).toEqual(['mixin-parse']);
  });
  it('mixin-package', () => {
    const cfg = JSON.stringify({ compatibilityLevel: 'JAVA_21', mixins: [] });
    expect(ids(project({ [MIX]: cfg }))).toEqual(['mixin-package']);
  });
  it('mixin-class-missing in source and jar', () => {
    expect(ids(project({ 'src/main/java/com/example/mixin/FooMixin.java': null }))).toEqual(['mixin-class-missing']);
    expect(ids(jar({ 'com/example/mixin/ClientMixin.class': null }))).toEqual(['mixin-class-missing']);
  });
  it('mixin-compat-level missing and invalid', () => {
    const base = { package: 'com.example.mixin', mixins: ['FooMixin'] };
    const r = lint(project({ [MIX]: JSON.stringify(base) })).diagnostics;
    expect(r.map((x) => [x.id, x.severity])).toEqual([['mixin-compat-level', 'warning']]);
    const bad = lint(project({ [MIX]: JSON.stringify({ ...base, compatibilityLevel: 'eight' }) })).diagnostics;
    expect(bad.map((x) => [x.id, x.severity])).toEqual([['mixin-compat-level', 'error']]);
  });
  it('mixin-duplicate within a config and across fabric.mod.json', () => {
    const cfg = JSON.stringify({ package: 'com.example.mixin', compatibilityLevel: 'JAVA_21', mixins: ['FooMixin', 'FooMixin'] });
    expect(ids(project({ [MIX]: cfg, 'src/main/java/com/example/mixin/ClientMixin.java': null }))).toEqual(['mixin-duplicate']);
    const f = fmj({ mixins: ['examplemod.mixins.json', 'examplemod.mixins.json'] });
    expect(ids(project({ [FMJ]: f }))).toEqual(['mixin-duplicate']);
  });
  it('object entries with environment', () => {
    const f = fmj({ mixins: [{ config: 'examplemod.mixins.json', environment: 'client' }] });
    expect(ids(project({ [FMJ]: f }))).toEqual([]);
    const bad = fmj({ mixins: [{ config: 'examplemod.mixins.json', environment: 'x' }] });
    expect(ids(project({ [FMJ]: bad }))).toEqual(['environment-invalid']);
  });
  it('mixin-refmap in jar', () => {
    const cfg = JSON.stringify({ package: 'com.example.mixin', compatibilityLevel: 'JAVA_21', refmap: 'examplemod.refmap.json', mixins: ['FooMixin'] });
    expect(ids(jar({ 'examplemod.mixins.json': cfg }))).toEqual(['mixin-refmap']);
  });
});

describe('access widener', () => {
  const withAw = (aw: string | null): string =>
    project({ [FMJ]: fmj({ accessWidener: 'examplemod.accesswidener' }), ...(aw === null ? {} : { 'src/main/resources/examplemod.accesswidener': aw }) });
  it('valid header with comments passes', () => {
    expect(ids(withAw('# comment\n\naccessWidener v2 named\naccessible class a/B\n'))).toEqual([]);
  });
  it('accesswidener-missing', () => {
    expect(ids(withAw(null))).toEqual(['accesswidener-missing']);
  });
  it('accesswidener-header', () => {
    expect(ids(withAw('accessible class a/B\n'))).toEqual(['accesswidener-header']);
    expect(ids(withAw('accessWidener v3 named'))).toEqual(['accesswidener-header']);
    expect(ids(withAw(''))).toEqual(['accesswidener-header']);
  });
});

describe('icon', () => {
  it('icon-missing', () => {
    expect(ids(project({ 'src/main/resources/assets/examplemod/icon.png': null }))).toEqual(['icon-missing']);
    expect(ids(jar({ 'assets/examplemod/icon.png': null }))).toEqual(['icon-missing']);
  });
  it('icon object form', () => {
    const f = fmj({ icon: { '16': 'assets/examplemod/icon.png', '128': 'assets/examplemod/big.png' } });
    expect(ids(project({ [FMJ]: f }))).toEqual(['icon-missing']);
  });
  it('icon-undeclared is only a note', () => {
    const r = lint(project({ [FMJ]: fmj({ icon: undefined }) })).diagnostics;
    expect(r.map((x) => [x.id, x.severity])).toEqual([['icon-undeclared', 'info']]);
  });
  it('icon-format', () => {
    expect(ids(project({ [FMJ]: fmj({ icon: 5 }) }))).toEqual(['icon-format']);
  });
});

describe('dependencies', () => {
  it('predicate parser', () => {
    for (const ok of ['*', '1.0.0', '>=1.2.3', '~1.21', '^1', '1.x', '1.20.*', '>=1.0 <2.0', '1.0.0-beta.1', '=1.0']) {
      expect(isValidPredicate(ok), ok).toBe(true);
    }
    for (const bad of ['', '>=', 'latest', '1.0 || 2.0', '>>1.0', '1..2', 'v1.0']) {
      expect(isValidPredicate(bad), bad).toBe(false);
    }
  });
  it('dependency-predicate in all sections', () => {
    for (const section of ['depends', 'recommends', 'suggests', 'breaks', 'conflicts']) {
      expect(ids(project({ [FMJ]: fmj({ [section]: { other: 'latest' } }) }))).toEqual(['dependency-predicate']);
    }
  });
  it('arrays of predicates', () => {
    expect(ids(project({ [FMJ]: fmj({ depends: { x: ['1.x', '2.x'] } }) }))).toEqual([]);
    expect(ids(project({ [FMJ]: fmj({ depends: { x: ['1.x', 'zzz'] } }) }))).toEqual(['dependency-predicate']);
  });
  it('"||" gets a specific hint', () => {
    const d = lint(project({ [FMJ]: fmj({ depends: { x: '1.0 || 2.0' } }) })).diagnostics[0]!;
    expect(d.hint).toContain('array');
  });
  it('dependency-format', () => {
    expect(ids(project({ [FMJ]: fmj({ depends: ['a'] }) }))).toEqual(['dependency-format']);
    expect(ids(project({ [FMJ]: fmj({ depends: { x: 5 } }) }))).toEqual(['dependency-format']);
    expect(ids(project({ [FMJ]: fmj({ depends: { x: [] } }) }))).toEqual(['dependency-format']);
  });
  it('placeholders in predicates are left alone in source', () => {
    expect(ids(project({ [FMJ]: fmj({ depends: { x: '>=${dep}' } }) }))).toEqual([]);
  });
});

describe('lang and nested jars', () => {
  it('lang-parse', () => {
    expect(ids(project({ 'src/main/resources/assets/examplemod/lang/de_de.json': '{"a": }' }))).toEqual(['lang-parse']);
    expect(ids(jar({ 'assets/examplemod/lang/de_de.json': '[1]' }))).toEqual(['lang-parse']);
  });
  it('lang files with trailing commas still pass', () => {
    expect(ids(project({ 'src/main/resources/assets/examplemod/lang/de_de.json': '{"a":"b",}' }))).toEqual([]);
  });
  it('jar-nested-missing', () => {
    const f = fmj({ jars: [{ file: 'META-INF/jars/lib.jar' }] });
    expect(ids(jar({ 'fabric.mod.json': f }))).toEqual(['jar-nested-missing']);
    expect(ids(jar({ 'fabric.mod.json': f, 'META-INF/jars/lib.jar': 'x' }))).toEqual([]);
  });
});

describe('targets', () => {
  it('missing path', () => {
    expect(ids('/definitely/not/here')).toEqual(['target-missing']);
  });
  it('garbage jar', () => {
    const f = join(tmp(), 'bad.jar');
    writeFileSync(f, 'not a zip file, just some text that is long enough');
    expect(ids(f)).toEqual(['jar-unreadable']);
  });
  it('stored jar entries work', () => {
    const f = join(tmp(), 'stored.jar');
    writeFileSync(f, createZip(goodJar(), { store: true }));
    expect(lint(f).diagnostics).toEqual([]);
  });
  it('unpacked jar folder with fabric.mod.json at the root', () => {
    const d = tmp();
    writeTree(d, goodJar());
    expect(lint(d).diagnostics).toEqual([]);
  });
  it('disable option', () => {
    const p = project({ [FMJ]: fmj({ license: undefined }) });
    expect(lint(p, { disable: ['license-missing'] }).diagnostics).toEqual([]);
  });
  it('counts', () => {
    const r = lint(project({ [FMJ]: fmj({ license: undefined, environment: 'x', icon: undefined }) }));
    expect(r.counts).toEqual({ error: 1, warning: 1, info: 1 });
  });
});

describe('hardening', () => {
  it('rejects resource paths that escape the project', () => {
    const d = project({ [FMJ]: fmj({ icon: '../../icon.png', accessWidener: '../../secret.txt', mixins: ['../../x.json'] }) });
    const r = lint(d).diagnostics.filter((x) => x.id === 'resource-path-invalid');
    expect(r).toHaveLength(3);
    expect(lint(d).diagnostics.some((x) => x.id === 'accesswidener-header')).toBe(false);
  });
  it('mixin-config-missing points at the real fabric.mod.json', () => {
    const r = lint(project({ [MIX]: null })).diagnostics[0]!;
    expect(r.file).toBe('src/main/resources/fabric.mod.json');
  });
  it('matches class names case-exactly', () => {
    const f = fmj({ entrypoints: { main: ['com.example.examplemod'] } });
    expect(ids(project({ [FMJ]: f }))).toContain('entrypoint-class-missing');
  });
  it('ignores stray sources in the project root', () => {
    const f = fmj({ entrypoints: { main: ['com.example.Stray'] } });
    const d = project({ [FMJ]: f, 'com/example/Stray.java': 'x' });
    expect(ids(d)).toContain('entrypoint-class-missing');
  });
  it('reports a corrupt zip as jar-unreadable instead of throwing', () => {
    const f = join(tmp(), 'bad.jar');
    const z = createZip({ 'fabric.mod.json': '{}' });
    z.writeUInt32LE(0xfffffff0, z.length - 22 + 16);
    writeFileSync(f, z);
    expect(lint(f).diagnostics.map((x) => x.id)).toEqual(['jar-unreadable']);
  });
});
