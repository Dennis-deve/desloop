import { toolGuide } from '../connect/tool-guides';

export interface Parsed { ok: boolean; url?: string; reason?: string; verify?: 'github' | 'scratch' | 'huggingface'; ref?: string }

/** Accepts only the share-link shape of the tool the learner picked. No redirects, no other hosts, no credentials. */
export function parseProjectUrl(tool: string, raw: string): Parsed {
  const g = toolGuide(tool);
  if (!g?.link) return { ok: false, reason: 'This tool has no project link. Describe what you did instead.' };
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return { ok: false, reason: 'That is not a web address.' }; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return { ok: false, reason: 'Use the https address from the tool.' };
  const clean = `${u.origin}${u.pathname}${tool === 'cyberchef' ? u.hash : ''}`;
  if (!g.link.test(clean)) return { ok: false, reason: `That does not look like a ${tool} project link. ${g.shareHint}` };
  let ref: string | undefined;
  if (g.verify === 'github') { const m = u.pathname.split('/').filter(Boolean); ref = `${m[0]}/${m[1]}`; }
  if (g.verify === 'scratch') ref = u.pathname.split('/').filter(Boolean)[1];
  if (g.verify === 'huggingface') { const m = u.pathname.split('/').filter(Boolean); ref = `${m[1]}/${m[2]}`; }
  return { ok: true, url: clean.replace(/\/$/, ''), verify: g.verify, ref };
}
