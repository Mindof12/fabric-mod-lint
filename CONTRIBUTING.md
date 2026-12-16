# Contributing

Thanks for helping! Bug reports and new checks are welcome.

## Setup

```sh
npm ci
npm run lint     # tsc --noEmit
npm test         # vitest, no network needed
npm run build    # tsup -> dist/
```

Node 18 or newer is required.

## Adding a check

1. Add the check to `src/checks.ts`. Give it a stable kebab-case `id`, a severity, a clear message and a fix hint.
2. Add tests to `test/checks.test.ts` for both the passing and the failing case, for folders and for jars where relevant. Fixtures are generated in the test (see `test/helpers.ts`, which includes a tiny zip writer); do not commit binary jars.
3. Document the id in the README table and add a line to `CHANGELOG.md`.

## The GitHub Action bundle

`dist/` is committed on purpose because the action runs `dist/action.js` directly. Run `npm run build` and commit the result whenever `src/` changes.

## Pull requests

Keep them focused, make sure `npm run lint`, `npm run build` and `npm test` pass, and avoid adding runtime dependencies.
