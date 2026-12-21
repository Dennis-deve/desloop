'use client';
import { useEffect, useState } from 'react';
import { chooseAction, detectOs, type Action, type Os } from '../lib/install';

const DONE = 'desloop-installed';
interface PromptEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

const standalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const wasDone = () => { try { return localStorage.getItem(DONE) === '1'; } catch { return false; } };
const markDone = () => { try { localStorage.setItem(DONE, '1'); } catch { /* not remembered */ } };

/** A small floating download arrow for this device's system. It disappears once the app is installed or downloaded. */
export function InstallArrow() {
  const [os, setOs] = useState<Os>('other');
  const [ev, setEv] = useState<PromptEvent | null>(null);
  const [hidden, setHidden] = useState(true);
  const [note, setNote] = useState('');
  const [steps, setSteps] = useState(false);
  useEffect(() => {
    if (standalone() || wasDone()) return;
    setOs(detectOs(navigator.userAgent, navigator.platform, navigator.maxTouchPoints));
    setHidden(false);
    const before = (e: Event) => { e.preventDefault(); setEv(e as PromptEvent); };
    const installed = () => { markDone(); setHidden(true); };
    window.addEventListener('beforeinstallprompt', before);
    window.addEventListener('appinstalled', installed);
    return () => { window.removeEventListener('beforeinstallprompt', before); window.removeEventListener('appinstalled', installed); };
  }, []);
  const action: Action = chooseAction(os, !!ev);
  if (hidden || action.kind === 'none') return null;

  async function go() {
    if (action.kind === 'file') {
      const a = document.createElement('a');
      a.href = action.url; a.rel = 'noopener'; a.download = ''; document.body.appendChild(a); a.click(); a.remove();
      setNote('Downloading…');
      markDone();
      setTimeout(() => setHidden(true), 3000); // the arrow leaves once the download has started
    } else if (action.kind === 'prompt' && ev) {
      await ev.prompt();
      const { outcome } = await ev.userChoice;
      if (outcome === 'accepted') { markDone(); setHidden(true); } else setEv(null);
    } else if (action.kind === 'ios-steps') setSteps((s) => !s);
  }
  return (
    <div className="install-arrow" data-testid="install-arrow" role="region" aria-label="Get the app">
      {steps && (
        <div className="install-steps card" data-testid="install-steps">
          <p><b>Add desloop to your Home Screen</b></p>
          <ol><li>Tap the <b>Share</b> button (the square with an arrow) in Safari.</li><li>Scroll and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li></ol>
          <button className="ghost small" onClick={() => { markDone(); setHidden(true); }}>Done, hide this</button>
        </div>
      )}
      <button type="button" onClick={() => void go()} data-testid="install-go" aria-label={action.label}>
        <span aria-hidden className="install-icon">⬇</span> {note || action.label}
      </button>
    </div>
  );
}
