export type JsonParse = { ok: true; value: unknown; lenient: boolean } | { ok: false; error: string };

/** Remove comments and trailing commas (Fabric reads JSON5-ish files). */
function toStrict(text: string): string {
  let out = '';
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i]!;
    if (c === '"') {
      let j = i + 1;
      while (j < n && text[j] !== '"') {
        if (text[j] === '\\') j++;
        j++;
      }
      out += text.slice(i, j + 1);
      i = j + 1;
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < n && text[i] !== '\n') i++;
    } else if (c === '/' && text[i + 1] === '*') {
      const e = text.indexOf('*/', i + 2);
      i = e < 0 ? n : e + 2;
    } else if (c === ',') {
      let j = i + 1;
      while (j < n && /\s/.test(text[j]!)) j++;
      if (text[j] === '}' || text[j] === ']') i++;
      else {
        out += c;
        i++;
      }
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** Strict JSON first; falls back to a lenient parse (comments, trailing commas) and flags it. */
export function parseJson(raw: string): JsonParse {
  const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  try {
    return { ok: true, value: JSON.parse(text), lenient: false };
  } catch (e) {
    try {
      return { ok: true, value: JSON.parse(toStrict(text)), lenient: true };
    } catch {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
}

export function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
