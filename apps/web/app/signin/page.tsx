import type { Metadata } from 'next';
import { SignInForm } from '../auth-forms';
export const metadata: Metadata = { title: 'Sign in · desloop', robots: { index: false, follow: true } };
export default function Page() { return <SignInForm />; }
