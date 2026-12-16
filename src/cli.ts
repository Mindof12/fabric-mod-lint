#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { run } from './run.js';
import type { OutputFormat } from './format.js';

const HELP = `fabric-mod-lint - lint Fabric mod projects and jars before release

Usage: fabric-mod-lint [options] [path...]

  path                 project folder or .jar (default: .)

Options:
  --format <fmt>       text (default), json or github
  --json               shorthand for --format json
  --max-warnings <n>   exit 1 when more than n warnings are reported
  --disable <ids>      comma separated check ids to skip (repeatable)
  -h, --help           show this help
  -v, --version        show the version

Exit codes: 0 ok, 1 errors (or too many warnings), 2 usage error.
`;

export interface CliIo {
  out(s: string): void;
  err(s: string): void;
}

export function main(argv: string[], io: CliIo, cwd: string = process.cwd()): number {
  const paths: string[] = [];
  const disable: string[] = [];
  let format: OutputFormat = 'text';
  let maxWarnings: number | undefined;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    const value = (): string | undefined => argv[++i];
    if (a === '-h' || a === '--help') {
      io.out(HELP);
      return 0;
    } else if (a === '-v' || a === '--version') {
      io.out(`${readVersion()}\n`);
      return 0;
    } else if (a === '--json') format = 'json';
    else if (a === '--format') {
      const v = value();
      if (v !== 'text' && v !== 'json' && v !== 'github') {
        io.err('--format must be text, json or github\n');
        return 2;
      }
      format = v;
    } else if (a === '--max-warnings') {
      const v = value();
      const n = v === undefined ? NaN : Number(v);
      if (!Number.isInteger(n) || n < 0) {
        io.err('--max-warnings needs a non-negative integer\n');
        return 2;
      }
      maxWarnings = n;
    } else if (a === '--disable') {
      const v = value();
      if (!v) {
        io.err('--disable needs a list of check ids\n');
        return 2;
      }
      disable.push(...v.split(',').map((s) => s.trim()).filter(Boolean));
    } else if (a.startsWith('-')) {
      io.err(`unknown option ${a}\n${HELP}`);
      return 2;
    } else paths.push(a);
  }
  const outcome = run({
    paths: paths.length ? paths : ['.'],
    format,
    disable,
    cwd,
    ...(maxWarnings !== undefined ? { maxWarnings } : {}),
  });
  io.out(outcome.output);
  return outcome.exitCode;
}

function readVersion(): string {
  try {
    const url = new URL('../package.json', import.meta.url);
    return (JSON.parse(readFileSync(url, 'utf8')) as { version: string }).version;
  } catch {
    return 'unknown';
  }
}

const entry = process.argv[1] ?? '';
if (/(^|[\\/])(cli\.(js|ts)|fabric-mod-lint)$/.test(entry)) {
  process.exitCode = main(process.argv.slice(2), {
    out: (s) => void process.stdout.write(s),
    err: (s) => void process.stderr.write(s),
  });
}
