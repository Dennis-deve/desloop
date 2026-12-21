import type { Metadata } from 'next';
import { SsoReturn } from '../../sso-return';
export const metadata: Metadata = { title: 'Signing in · desloop' };
export default function Page() { return <SsoReturn />; }
