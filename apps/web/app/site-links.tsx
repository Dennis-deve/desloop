/** The row of links to the public pages. Plain links, so it works on the server and without JavaScript. */
const LINKS: [string, string][] = [['/how-it-works', 'How it works'], ['/who-its-for', 'Who it is for'], ['/curriculum', 'Curriculum'], ['/labs', 'Labs'], ['/offline-learning', 'Offline'], ['/guides', 'Free guides']];
export function SiteLinks({ current }: { current?: string }) {
  return (
    <nav className="sitelinks" aria-label="About desloop">
      {LINKS.map(([href, label]) => <a key={href} href={href} aria-current={current === href ? 'page' : undefined}>{label}</a>)}
    </nav>
  );
}
