export function escapeCsv(value: unknown): string {
  const text = String(value ?? "");
  const sanitized =
    typeof value === "string" && /^[ \t]*[=+\-@]/.test(text) ? `'${text}` : text;
  if (/[",\n\r]/.test(sanitized)) {
    return `"${sanitized.replace(/"/g, '""')}"`;
  }
  return sanitized;
}

export function formatCsvRows(rows: Array<(string | number)[]>): string {
  return "\uFEFF" + rows.map((row) => row.map(escapeCsv).join(",")).join("\n");
}
