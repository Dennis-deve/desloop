/** Removes anything personal or secret from text before it is stored, shown in an email, or sent to the AI. */
export function scrub(text: string | null | undefined, max = 1500): string {
  return String(text ?? '')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/\b(?:postgres(?:ql)?|mysql|redis|https?):\/\/[^\s'"]*@[^\s'"]+/gi, '[connection-string]')
    .replace(/\bBearer\s+[\w.~+/=-]+/gi, 'Bearer [token]')
    .replace(/\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/g, '[jwt]')
    .replace(/\b(?:gsk_|sk-|re_|rk_|pk_)[\w-]{8,}/g, '[api-key]')
    .replace(/\+?\d[\d\s().-]{8,}\d/g, '[number]')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[id]')
    .replace(/\b[A-Za-z0-9+/_-]{32,}={0,2}\b/g, '[secret]')
    .slice(0, max);
}

/** Turns /children/3f2a…/progress into /children/:id/progress so one bug is one row. */
export function routeShape(path: string): string {
  return path.split('?')[0]
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    .replace(/\/\d+(?=\/|$)/g, '/:id')
    .slice(0, 160);
}
