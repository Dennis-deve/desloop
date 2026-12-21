/** "Loop", the desloop mascot. An original round robot-bird with a loop on its head. */
export function Loop({ size = 96, mood = 'happy', className }: { size?: number; mood?: 'happy' | 'cheer' | 'think'; className?: string }) {
  const mouth = mood === 'cheer' ? 'M38 66 Q50 84 62 66 Z' : mood === 'think' ? 'M42 70 H58' : 'M38 66 Q50 78 62 66';
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="Loop, your learning buddy" className={className}>
      <ellipse cx="50" cy="94" rx="24" ry="4" fill="#000" opacity="0.10" />
      <path d="M50 8 a12 12 0 1 1 -0.1 0" fill="none" stroke="#f5b700" strokeWidth="5" strokeLinecap="round" transform="translate(0 -2) scale(1 .9) translate(0 6)" />
      <rect x="18" y="26" width="64" height="62" rx="30" fill="#6c4cf1" />
      <ellipse cx="50" cy="62" rx="26" ry="22" fill="#8f78ff" />
      <circle cx="37" cy="48" r="10" fill="#fff" />
      <circle cx="63" cy="48" r="10" fill="#fff" />
      <circle cx={mood === 'think' ? 40 : 38} cy={mood === 'think' ? 45 : 49} r="5" fill="#2b2140" />
      <circle cx={mood === 'think' ? 66 : 64} cy={mood === 'think' ? 45 : 49} r="5" fill="#2b2140" />
      <circle cx="39.5" cy="47" r="1.6" fill="#fff" />
      <circle cx="65.5" cy="47" r="1.6" fill="#fff" />
      <path d={mouth} fill={mood === 'cheer' ? '#fff' : 'none'} stroke="#2b2140" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="26" cy="62" r="5" fill="#ff8fa3" opacity="0.7" />
      <circle cx="74" cy="62" r="5" fill="#ff8fa3" opacity="0.7" />
      <path d="M18 56 q-10 6 -6 18" fill="none" stroke="#6c4cf1" strokeWidth="7" strokeLinecap="round" />
      <path d="M82 56 q10 6 6 18" fill="none" stroke="#6c4cf1" strokeWidth="7" strokeLinecap="round" />
    </svg>
  );
}
