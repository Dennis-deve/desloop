/** Reads a school's pupil list from a spreadsheet saved as CSV, or from plain lines of names. Pure, so it is easy to test. */
export type Band = '7-12' | '13-17';
export interface PupilRow { line: number; displayName: string; ageBand: Band | null; problem: string | null }
export interface ParsedRoster { rows: PupilRow[]; ok: PupilRow[]; problems: PupilRow[]; usedHeader: boolean }

/** Splits CSV text into cells. Handles quotes, commas or semicolons or tabs, and Windows line ends. */
export function splitCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const first = src.split(/\r?\n/).find((l) => l.trim()) ?? '';
  const sep = [',', ';', '\t'].map((s) => [s, first.split(s).length] as const).sort((a, b) => b[1] - a[1])[0];
  const d = sep[1] > 1 ? sep[0] : ',';
  const out: string[][] = []; let row: string[] = []; let cell = ''; let q = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) { if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === d) { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && src[i + 1] === '\n') i++; row.push(cell.trim()); cell = ''; if (row.some(Boolean)) out.push(row); row = []; }
    else cell += ch;
  }
  row.push(cell.trim()); if (row.some(Boolean)) out.push(row);
  return out;
}

const NAME = /^(full\s*)?(pupil|student|child|learner)?\s*name$|^name$/i;
const FIRST = /^first\s*name$|^given/i; const LAST = /^(last|sur|family)\s*name$/i;
const AGE = /^age(\s*(band|group))?$|^class\s*age$/i;

export function bandFor(v: string, fallback: Band | null): Band | null {
  const t = v.trim();
  if (!t) return fallback;
  if (/^7\s*[-–to]+\s*12$/i.test(t)) return '7-12';
  if (/^13\s*[-–to]+\s*17$/i.test(t)) return '13-17';
  const n = Number(t);
  if (Number.isInteger(n)) return n >= 7 && n <= 12 ? '7-12' : n >= 13 && n <= 17 ? '13-17' : null;
  return null;
}

/** `defaultBand` is used when a row has no age. Rows with a problem are listed so the teacher can fix the file; they are never sent. */
export function parseRoster(text: string, defaultBand: Band | null): ParsedRoster {
  const grid = splitCsv(text);
  const head = grid[0]?.map((h) => h.trim()) ?? [];
  const nameCol = head.findIndex((h) => NAME.test(h)); const firstCol = head.findIndex((h) => FIRST.test(h)); const lastCol = head.findIndex((h) => LAST.test(h));
  const usedHeader = nameCol >= 0 || firstCol >= 0;
  const ageCol = usedHeader ? head.findIndex((h) => AGE.test(h)) : -1;
  const data = usedHeader ? grid.slice(1) : grid;
  const seen = new Set<string>();
  const rows = data.map((cells, i): PupilRow => {
    const line = i + 1 + (usedHeader ? 1 : 0);
    const displayName = (usedHeader ? (nameCol >= 0 ? cells[nameCol] : `${cells[firstCol] ?? ''} ${lastCol >= 0 ? cells[lastCol] ?? '' : ''}`) : cells[0] ?? '').replace(/\s+/g, ' ').trim();
    const rawAge = ageCol >= 0 ? cells[ageCol] ?? '' : !usedHeader && cells[1] ? cells[1] : '';
    const ageBand = bandFor(rawAge, defaultBand);
    let problem: string | null = null;
    if (displayName.length < 2) problem = 'Name is missing or too short';
    else if (displayName.length > 60) problem = 'Name is longer than 60 letters';
    else if (!ageBand) problem = rawAge ? `Age "${rawAge}" must be 7 to 17` : 'No age, and no default age chosen';
    else if (seen.has(`${displayName.toLowerCase()}|${ageBand}`)) problem = 'Listed twice';
    if (!problem) seen.add(`${displayName.toLowerCase()}|${ageBand}`);
    return { line, displayName, ageBand, problem };
  });
  return { rows, ok: rows.filter((r) => !r.problem), problems: rows.filter((r) => r.problem), usedHeader };
}
