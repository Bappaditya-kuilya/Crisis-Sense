const FORMULA_PREFIX_RE = /^[\s\u0000-\u001F]*[=+\-@\t\r]/;

/**
 * Escapes a single CSV cell per RFC 4180 while neutralizing spreadsheet formula injection
 * (cells starting with =, +, -, @, tab, or carriage return are prefixed with a single quote).
 */
export function escapeCsvCell(val: unknown): string {
  const raw = val === null || val === undefined ? "" : String(val);
  const normalized = raw.replace(/\r\n/g, " ").replace(/[\r\n]/g, " ");
  const neutralized = FORMULA_PREFIX_RE.test(normalized) ? `'${normalized}` : normalized;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

/**
 * Builds a complete CSV document string with formula-safe escaping for every cell.
 */
export function buildSafeCsv(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map(escapeCsvCell).join(",");
  const dataLines = rows.map((row) => row.map(escapeCsvCell).join(","));
  return [headerLine, ...dataLines].join("\n");
}
