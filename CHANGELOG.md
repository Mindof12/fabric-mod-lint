# Changelog

## Unreleased

- Reject resource paths that escape the project (`resource-path-invalid`).
- Case-exact class and resource lookup in project folders; project root is no longer a code root.
- Zip size, total and entry limits; all read failures become `jar-unreadable`.
- Mixin config missing diagnostic now points at the real fabric.mod.json path.

## 0.1.0

- Initial release.
- Lint a project folder or a built `.jar` (built-in zip reader, no runtime dependencies).
- Checks for `fabric.mod.json` (required fields, id format, version placeholder, license, environment), entrypoints, mixin configs, access wideners, icons, dependency version predicates, nested jars and language files.
- Output as text, JSON or GitHub annotations; `--max-warnings`; `--disable`.
- GitHub Action with `path` and `fail-on-warnings` inputs.
