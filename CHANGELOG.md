# Changelog

## 0.1.0

- Initial release.
- Lint a project folder or a built `.jar` (built-in zip reader, no runtime dependencies).
- Checks for `fabric.mod.json` (required fields, id format, version placeholder, license, environment), entrypoints, mixin configs, access wideners, icons, dependency version predicates, nested jars and language files.
- Output as text, JSON or GitHub annotations; `--max-warnings`; `--disable`.
- GitHub Action with `path` and `fail-on-warnings` inputs.
