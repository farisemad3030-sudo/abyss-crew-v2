import ar from './ar.json';

type Dict = Record<string, unknown>;

export function t(path: string, vars?: Record<string, string | number>): string {
  const parts = path.split('.');
  let current: unknown = ar as Dict;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in (current as Dict)) {
      current = (current as Dict)[part];
    } else {
      return path;
    }
  }
  let text = typeof current === 'string' ? current : path;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replace(`{${k}}`, String(v));
    }
  }
  return text;
}
