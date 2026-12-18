// Common UTF-8 spreadsheet export for the browser and the LAN referee.
export function csvText(rows: (string | number)[][]) {
  const cell = (v: string | number) =>
    '"' +
    String(v)
      .replace(/^\s*[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"'
  return '\ufeff' + rows.map((row) => row.map(cell).join(',')).join('\r\n')
}
