import type { Metadata } from 'next';
import { Showcase } from '../../projects-panel';

export const metadata: Metadata = { title: 'Projects · desloop Academy', robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ token: string }> }) { return <Showcase token={(await params).token} />; }
