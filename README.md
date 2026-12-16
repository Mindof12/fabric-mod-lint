# fabric-mod-lint

Lint a Fabric mod project or a built jar before you release it.

Typical release mistakes are boring and easy to miss: `version` is still `${version}` in the jar, a mixin class was renamed but is still listed in the config, the icon path is wrong, an access widener has a bad header, a dependency predicate has a typo. `fabric-mod-lint` finds these in seconds, from the command line or in CI, and tells you how to fix each one.

- No runtime dependencies (jars are read with a tiny built-in zip reader based on `node:zlib`).
- Works on a source project folder or a finished `.jar`.
- Text, JSON and GitHub annotation output.
- Node 18 or newer.

## Install

```sh
npm install --save-dev fabric-mod-lint
# or run it once
npx fabric-mod-lint path/to/project
```

## Quick start

```sh
npx fabric-mod-lint .                       # a project folder
npx fabric-mod-lint build/libs/mymod-1.0.0.jar
npx fabric-mod-lint --max-warnings 0 .      # warnings fail too
npx fabric-mod-lint --format github .       # GitHub annotations
```

Example output:

```
build/libs/mymod-1.0.0.jar (jar)
  error   version-placeholder  "version" is still the unexpanded placeholder "${version}".
          in fabric.mod.json
          fix: Make sure processResources expands ${version} ...

1 error(s), 0 warning(s), 0 note(s)
```

### GitHub Action

```yaml
- uses: actions/checkout@v4
- run: ./gradlew build
- uses: Mindof12/fabric-mod-lint@v0
  with:
    path: build/libs/mymod-1.0.0.jar   # folder or jar, one per line for several
    fail-on-warnings: 'true'
```

Problems show up as annotations on the run. The action runs `dist/action.js`, which is a bundled build that is **committed to the repository** (run `npm run build` and commit `dist/` after changing `src/`).

## CLI reference

```
fabric-mod-lint [options] [path...]
```

| Option | Meaning |
| --- | --- |
| `path` | Project folder or `.jar` (default `.`). Several allowed. |
| `--format <text\|json\|github>` | Output format (default `text`). |
| `--json` | Same as `--format json`. |
| `--max-warnings <n>` | Exit 1 when more than `n` warnings are reported. |
| `--disable <ids>` | Comma separated check ids to skip (repeatable). |
| `-h`, `--help`, `-v`, `--version` | Help and version. |

Exit codes: `0` ok, `1` errors (or too many warnings), `2` usage error.

JSON output: `{ "results": [{ "target", "kind", "diagnostics": [{ "id", "severity", "message", "hint", "file" }], "counts" }], "summary": { "errors", "warnings", "infos" } }`.

## API

```ts
import { lint, run, formatText } from 'fabric-mod-lint';

const result = lint('build/libs/mymod-1.0.0.jar', { disable: ['icon-undeclared'] });
for (const d of result.diagnostics) console.log(d.severity, d.id, d.message, d.hint);
console.log(result.counts); // { error, warning, info }
```

Exports: `lint`, `lintSource`, `runChecks`, `run`, `runAction`, `formatText`, `formatJson`, `formatGithub`, `isValidPredicate`, `DirSource`, `JarSource`, `ZipReader`, and the types `Diagnostic`, `LintResult`, `LintOptions`, `ProjectSource`, `Severity`. ESM and CJS builds with type declarations are included.

## Checks

| Id | Severity | What it catches |
| --- | --- | --- |
| `fmj-missing` | error | `fabric.mod.json` not found |
| `fmj-parse` | error | not valid JSON / not an object |
| `fmj-nonstandard-json` | warning | comments or trailing commas |
| `fmj-required` | error | `schemaVersion`, `id` or `version` missing |
| `fmj-field-type` | error | wrong type for `schemaVersion`, `id`, `version` |
| `fmj-schema-version` | warning | `schemaVersion` other than 1 |
| `id-format` | error | invalid mod id (also checks `provides`) |
| `version-placeholder` | error | jar still contains `${version}` |
| `placeholder-unexpanded` | warning | jar `name`/`description` has a placeholder |
| `version-format` | warning | version is not semantic |
| `license-missing` | warning | no `license` |
| `environment-invalid` | error | `environment` not `*`, `client`, `server` |
| `entrypoint-format` | error | malformed `entrypoints` |
| `entrypoint-class-missing` | error | entrypoint class not in sources / jar |
| `mixin-entry-format` | error | malformed `mixins` entry |
| `mixin-config-missing` | error | referenced mixin config not found |
| `mixin-parse` | error | mixin config invalid |
| `mixin-package` | error | mixin config has no `package` |
| `mixin-class-missing` | error | listed mixin class not found |
| `mixin-compat-level` | warning / error | `compatibilityLevel` missing / invalid |
| `mixin-duplicate` | warning | duplicate config or mixin class |
| `mixin-refmap` | warning | refmap named but absent from the jar |
| `accesswidener-missing` | error | access widener file not found |
| `accesswidener-header` | error | bad `accessWidener vN namespace` header |
| `icon-missing` / `icon-format` | error | icon file absent / malformed |
| `icon-undeclared` | info | no `icon` set |
| `dependency-format` | error | `depends`-style section malformed |
| `dependency-predicate` | error | invalid version predicate |
| `jar-nested-missing` | error | `jars` entry not in the jar |
| `lang-parse` | error | a `lang/*.json` file does not parse |
| `resource-path-invalid` | error | mixin config, icon or access widener path escapes the resources |
| `target-missing`, `jar-unreadable` | error | path missing / not a readable jar |

## Limitations

- Version predicate validation approximates Fabric Loader's semver rules; it has not been verified against the loader's own parser, so please report false positives.
- In a project folder, entrypoint and mixin classes are matched by exact-case source file name; inner classes (`Outer$Inner`) match their outer source file, while in a jar the exact `Outer$Inner.class` must exist.
- Resource references containing `..` segments or drive letters are reported as errors and never read.
- Jars are bounded (32 MiB per entry, 256 MiB total, 20000 entries) to avoid zip bombs.

- Class checks in source folders match files by name (`.java`, `.kt`, `.scala`, `.groovy` under `src/*/<language>`), so generated classes, Kotlin top-level file classes and similar cases are not recognised there. Lint the built jar for an exact answer. Entrypoints with a non-default adapter only warn in source folders.
- Jar reading supports stored and deflate entries; zip64 and encrypted archives are not supported.
- Mixin configs are only checked structurally; targets, injection points and `@Mixin` annotations are not analysed.
- Version predicates are checked syntactically, not against real versions.
- Nested jars inside the jar are not opened.
- Resource roots are every `src/*/resources` folder (or the folder itself when it contains `fabric.mod.json`).

## License

MIT, copyright Mindof12.
