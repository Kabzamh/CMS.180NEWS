import { Mic } from 'lucide-react';

/**
 * Studio-grade VU meter: a radial level ring with a glowing mic core.
 * The level (0..1) drives a 270° arc that shifts from green to amber to red,
 * exactly like a professional studio meter.
 */
export function StudioVuMeter({ level, active }: { level: number; active?: boolean }) {
  const pct = Math.min(1, Math.max(0, level));
  const color = pct > 0.85 ? '#f87171' : pct > 0.6 ? '#fbbf24' : '#4ade80';
  const r = 42;
  const circumference = 2 * Math.PI * r;
  const arc = pct * 0.75 * circumference;

  return (
    <div className={`relative grid size-28 place-items-center transition-opacity duration-200 ${active ? 'opacity-100' : 'opacity-40'}`}>
      <svg viewBox="0 0 100 100" className="size-28 -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="6" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${arc} ${circumference - arc}`}
          style={{ transition: 'stroke-dasharray 60ms linear, stroke 150ms ease' }}
        />
      </svg>
      <Mic
        className="absolute h-8 w-8 text-white"
        style={{ filter: `drop-shadow(0 0 8px ${color}66)` }}
        aria-hidden="true"
      />
    </div>
  );
}
