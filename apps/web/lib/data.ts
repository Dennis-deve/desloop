/** Data Lab helpers: read a small CSV and describe a column. Runs on the device, no internet needed. */
export interface Table { headers: string[]; rows: string[][] }

export const MAX_ROWS = 200;
export const MAX_COLS = 10;

/** Reads simple CSV, including quoted fields with commas. Stops at MAX_ROWS so a huge paste cannot freeze the page. */
export function parseCsv(text: string): Table {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim() !== '');
  const split = (line: string): string[] => {
    const out: string[] = []; let cur = ''; let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { out.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
    out.push(cur.trim());
    return out.slice(0, MAX_COLS);
  };
  if (lines.length === 0) return { headers: [], rows: [] };
  const headers = split(lines[0]);
  const rows = lines.slice(1, MAX_ROWS + 1).map((l) => { const r = split(l); while (r.length < headers.length) r.push(''); return r.slice(0, headers.length); });
  return { headers, rows };
}

export const isNumericColumn = (t: Table, col: number) => {
  const vals = t.rows.map((r) => r[col]).filter((v) => v !== '');
  return vals.length > 0 && vals.every((v) => Number.isFinite(Number(v)));
};

export interface Stats { count: number; min: number; max: number; mean: number; median: number; total: number }

export function describe(values: number[]): Stats | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const total = s.reduce((a, b) => a + b, 0);
  const mid = Math.floor(s.length / 2);
  return { count: s.length, min: s[0], max: s[s.length - 1], mean: total / s.length, median: s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2, total };
}

/** Practice data. All of it is made up for learning and says so on screen. */
export const SAMPLES: { key: string; name: string; why: string; csv: string; adult?: boolean }[] = [
  { key: 'goals', name: 'Goals in school matches', why: 'Sports teams use numbers like these to see who is improving.', csv: 'Match,Goals\nWeek 1,2\nWeek 2,0\nWeek 3,3\nWeek 4,1\nWeek 5,4\nWeek 6,2' },
  { key: 'prices', name: 'Market prices (GH₵)', why: 'Shops and farmers compare prices to decide what to sell and when.', csv: 'Item,Price\nTomatoes,12\nOnions,9\nMangoes,5\nBananas,4\nPepper,15\nYam,20' },
  { key: 'budget', adult: true, name: 'Monthly budget (GH₵)', why: 'Households and small businesses use a chart like this to see where the money goes and where they can save. Made-up numbers.', csv: 'Spending,Amount\nRent,1200\nFood,900\nTransport,450\nData and airtime,150\nSchool fees,600\nSavings,300' },
  { key: 'sales', adult: true, name: 'Shop sales this week (GH₵)', why: 'A shop owner who can see sales by day knows when to stock more, when to run a promotion and when to open late. Made-up numbers.', csv: 'Day,Sales\nMon,820\nTue,760\nWed,910\nThu,880\nFri,1450\nSat,1980\nSun,640' },
  { key: 'rain', name: 'Rain in a month (mm)', why: 'Farmers and city planners study rainfall to plan crops and drains.', csv: 'Month,Rain\nMarch,60\nApril,110\nMay,170\nJune,230\nJuly,90\nAugust,40' },
];
