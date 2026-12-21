'use client';
import { useState } from 'react';
import Link from 'next/link';
import { RequireRole } from '../auth-gate';
import { BillingSection } from '../billing-section';

function Plan() {
  const [error, setError] = useState('');
  return (
    <main>
      <p><Link href="/">← Back</Link></p>
      <h1>Your plan</h1>
      {error && <p role="alert" className="msg error">{error}</p>}
      <BillingSection setError={setError} />
    </main>
  );
}
export default function Page() { return <RequireRole>{() => <Plan />}</RequireRole>; }
