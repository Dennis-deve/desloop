'use client';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Text that rises and fades in as it comes into view, one after another (a soft stagger), on every screen.
 * Safe by design:
 *  - Only runs for people who have not asked for reduced motion. Otherwise nothing is hidden at all.
 *  - Marks text only in the first 1.5 seconds after a screen opens, so live changes (chat, timers, lab readings) never flicker.
 *  - Never touches editors, canvases, live regions or anything marked data-no-motion.
 *  - Without JavaScript, nothing is hidden, so search engines and slow phones always see the words.
 */
const TARGETS = 'h1, h2, h3, h4, p, li, summary, label, blockquote, figcaption, .card, .chip, .btn-link, .hero svg, .hero img';
const SKIP = '[data-no-motion], [aria-live], [role=status], [role=alert], textarea, pre, code, canvas, svg svg, .monaco-editor, .cm-editor, .sheet, .sheet-wrap, nav, .tab';

export function TextMotion() {
  const path = usePathname();
  useEffect(() => {
    if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
    const root = document.querySelector('main.page');
    if (!root) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { (e.target as HTMLElement).classList.add('rv-in'); io.unobserve(e.target); }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
    const seen = new WeakSet<Element>();
    let open = true; let queued = false; let order = 0;
    const tag = () => {
      queued = false;
      if (!open) return;
      root.querySelectorAll<HTMLElement>(TARGETS).forEach((el) => {
        if (seen.has(el) || el.closest(SKIP)) return;
        seen.add(el); el.dataset.rv = ''; el.style.setProperty('--rv-delay', `${Math.min(order++, 9) * 55}ms`);
        if (/^H[1-4]$/.test(el.tagName)) el.dataset.rv = 'head';
        io.observe(el);
      });
      setTimeout(() => { order = 0; }, 120); // each wave of text staggers from the start again
    };
    // Once a piece of text has arrived, hand it back to its own styles (so buttons and cards keep their press and hover effects).
    const done = (e: Event) => { const el = e.target as HTMLElement; if ((e as TransitionEvent).propertyName === 'opacity' && el.dataset?.rv !== undefined && el.classList.contains('rv-in')) { el.removeAttribute('data-rv'); el.classList.remove('rv-in'); el.style.removeProperty('--rv-delay'); } };
    root.addEventListener('transitionend', done);
    const mo = new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(tag); } });
    mo.observe(root, { childList: true, subtree: true });
    tag();
    const close = setTimeout(() => { open = false; mo.disconnect(); }, 1500);
    return () => { root.removeEventListener('transitionend', done); clearTimeout(close); mo.disconnect(); io.disconnect(); root.querySelectorAll('[data-rv]').forEach((el) => { el.removeAttribute('data-rv'); el.classList.remove('rv-in'); (el as HTMLElement).style.removeProperty('--rv-delay'); }); };
  }, [path]);
  return null;
}
