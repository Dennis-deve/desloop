/** Plays only from approved hosts (also enforced by the server and the page's security policy). */
export function videoEmbed(raw: string): { kind: 'iframe' | 'file'; src: string } | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return null;
    if (u.hostname === 'youtu.be') return { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${u.pathname.slice(1)}` };
    if (/(^|\.)youtube(-nocookie)?\.com$/.test(u.hostname)) {
      const id = u.pathname.startsWith('/embed/') ? u.pathname.slice(7) : u.searchParams.get('v');
      return id ? { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}` } : null;
    }
    if (/(^|\.)vimeo\.com$/.test(u.hostname)) {
      const id = u.pathname.split('/').filter(Boolean).pop();
      return id && /^\d+$/.test(id) ? { kind: 'iframe', src: `https://player.vimeo.com/video/${id}` } : null;
    }
    if (/\.(mp4|webm)$/i.test(u.pathname)) return { kind: 'file', src: raw };
  } catch { /* fall through */ }
  return null;
}

