/** Age bands and the rule for what each band may open. Used by every lab that has an age rule. */
export type Band = '7-12' | '13-17' | 'adult';
const ORDER: Band[] = ['7-12', '13-17', 'adult'];
export const isBand = (b: unknown): b is Band => ORDER.includes(b as Band);
/** A lab with minimum band `min` is open to that band and older. An unknown band is treated as the youngest. */
export const allowed = (min: Band, band: string | null | undefined): boolean => ORDER.indexOf(isBand(band) ? band : '7-12') >= ORDER.indexOf(min);
