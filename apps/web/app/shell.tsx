'use client';
import type { ReactNode } from 'react';
import { AccountLinks } from './account-links';
import { Loop } from './mascot';

/** Kept for screens that still spread these. Real styling lives in globals.css. */
export const card = {} as const;
export const inputStyle = {} as const;

export function Header({ title, name, onSignOut }: { title: string; name?: string; onSignOut: () => void }) {
  return (
    <header className="topbar">
      <div className="brand">
        <Loop size={48} />
        <div>
          <h1>{title}</h1>
          {name && <small>Signed in as {name}</small>}
        </div>
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <AccountLinks />
        <button className="ghost small" onClick={onSignOut}>Sign out</button>
      </div>
    </header>
  );
}

export function Notice({ error, ok }: { error?: string; ok?: string }) {
  if (error) return <p role="alert" className="msg error">{error}</p>;
  if (ok) return <p role="status" className="msg ok">{ok}</p>;
  return null;
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="card"><h2 style={{ marginTop: 0 }}>{title}</h2>{children}</section>;
}
