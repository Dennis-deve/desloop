'use client';
import { useParams } from 'next/navigation';
import { VerifyCertificate } from '../../inbox-panel';

export default function Page() {
  const { code } = useParams<{ code: string }>();
  return <VerifyCertificate code={String(code)} />;
}
