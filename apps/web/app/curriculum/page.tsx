import type { Metadata } from 'next';
import { SitePage } from '../site-page';
import { CurriculumView } from '../curriculum-view';

export const metadata: Metadata = { title: 'Curriculum · desloop Academy', description: 'Every course, week by week: web, games, AI, robotics, Python, cybersecurity, cloud and more, for children, teens and adults.', alternates: { canonical: '/curriculum' } };

export default function Page() {
  return (
    <SitePage path="/curriculum" eyebrow="Curriculum" title="Every course, week by week" intro="Every course runs six weeks (never less than a month). Every week ends with something you make in a real tool.">
      <CurriculumView />
    </SitePage>
  );
}
