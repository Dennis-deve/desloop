/* The desloop wordmark. Dark artwork on light screens, light artwork on dark screens. */
export function Logo({ height = 34, className }: { height?: number; className?: string }) {
  return (
    <span className={className} style={{ display: 'inline-flex', alignItems: 'center' }}>
      <img src="/brand/logo-dark.png" alt="desloop Academy" className="logo-dark" style={{ height, width: 'auto' }} />
      <img src="/brand/logo-light.png" alt="" aria-hidden="true" className="logo-light" style={{ height: height * 1.15, width: 'auto' }} />
    </span>
  );
}
