import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SignUpForm } from '../auth-forms';
export const metadata: Metadata = { title: 'Create an account · desloop', description: 'Create a free desloop Academy account for a family, school, teacher or adult learner.', alternates: { canonical: '/signup' } };
export default function Page() { return <Suspense><SignUpForm /></Suspense>; }
