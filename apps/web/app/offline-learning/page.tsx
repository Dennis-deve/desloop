import type { Metadata } from 'next';
import { SitePage } from '../site-page';
import { OFFLINE } from '../../lib/marketing';

export const metadata: Metadata = { title: 'Learning offline · desloop Academy', description: 'Lessons, quizzes and most labs keep working with no internet. See what needs a connection.', alternates: { canonical: '/offline-learning' } };

export default function Page() {
  return (
    <SitePage path="/offline-learning" eyebrow="Offline first" title="Learning does not stop when the internet does" intro="Saved on your device. Progress syncs when you reconnect.">
      <section><div className="table-wrap"><table className="compare"><thead><tr><th>Feature</th><th>Offline?</th></tr></thead><tbody>{OFFLINE.map(([f, o]) => <tr key={f}><td>{f}</td><td>{o}</td></tr>)}</tbody></table></div></section>
    </SitePage>
  );
}
