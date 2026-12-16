import { useEffect, useMemo, useRef, useState } from 'react';
import { fmtDuration, fmtPeriod } from '@/lib/format';
import type { Granularity } from '@/lib/types';

export interface PeriodPoint {
  period: string;
  regularMinutes: number;
  overtimeMinutes: number;
  lateArrivals: number;
}

const H = 260;
const PAD = { top: 12, right: 8, bottom: 28, left: 44 };

function niceMax(v: number) {
  if (v <= 0) return 8;
  const step = v <= 10 ? 2 : v <= 40 ? 5 : v <= 100 ? 20 : v <= 400 ? 50 : 100;
  return Math.ceil(v / step) * step;
}

/**
 * Stacked bars: regular hours (series 1) + overtime (series 2) per period.
 * Hand-built SVG: no chart library, ~0 KB, theme-aware via CSS variables.
 */
export function HoursChart({ data, granularity }: { data: PeriodPoint[]; granularity: Granularity }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [width, setWidth] = useState(720);

  // Measure once mounted and on resize (no layout thrash during hover).
  useEffect(() => {
    if (!wrap.current) return;
    const ro = new ResizeObserver(([e]) => e && setWidth(Math.max(320, Math.floor(e.contentRect.width))));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);

  const { maxH, ticks } = useMemo(() => {
    const max = niceMax(Math.max(0, ...data.map((d) => (d.regularMinutes + d.overtimeMinutes) / 60)));
    const count = 4;
    return { maxH: max, ticks: Array.from({ length: count + 1 }, (_, i) => (max / count) * i) };
  }, [data]);

  const innerW = width - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const slot = innerW / Math.max(1, data.length);
  const barW = Math.min(44, Math.max(8, slot * 0.58));
  const y = (hours: number) => PAD.top + innerH - (hours / maxH) * innerH;
  const labelEvery = Math.ceil(data.length / Math.max(1, Math.floor(innerW / 64)));
  const active = hover !== null ? data[hover] : undefined;

  return (
    <div ref={wrap} className="relative" onMouseLeave={() => setHover(null)}>
      <svg width={width} height={H} role="img" aria-label="Worked hours per period, split into regular and overtime" className="block overflow-visible">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeDasharray={t === 0 ? undefined : '3 4'} />
            <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--subtle)" className="tabular">
              {t}h
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = PAD.left + slot * i + slot / 2;
          const regH = d.regularMinutes / 60;
          const otH = d.overtimeMinutes / 60;
          const yReg = y(regH);
          const yTop = y(regH + otH);
          const gap = otH > 0 ? 2 : 0; // 2px surface gap between stacked segments
          const dim = hover !== null && hover !== i;
          return (
            <g key={d.period} opacity={dim ? 0.45 : 1} style={{ transition: 'opacity 120ms' }}>
              {regH > 0 ? <path d={barPath(cx - barW / 2, yReg, barW, y(0) - yReg, otH > 0 ? 0 : 4)} fill="var(--series-1)" /> : null}
              {otH > 0 ? <path d={barPath(cx - barW / 2, yTop, barW, Math.max(1, yReg - yTop - gap), 4)} fill="var(--series-2)" /> : null}
              {i % labelEvery === 0 ? (
                <text x={cx} y={H - 8} textAnchor="middle" fontSize={11} fill="var(--muted)">
                  {shortLabel(d.period, granularity)}
                </text>
              ) : null}
              {/* hit target: full slot height, wider than the bar */}
              <rect x={PAD.left + slot * i} y={PAD.top} width={slot} height={innerH} fill="transparent" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${fmtPeriod(d.period, granularity)}: ${fmtDuration(d.regularMinutes + d.overtimeMinutes)} worked, ${fmtDuration(d.overtimeMinutes)} overtime`} />
            </g>
          );
        })}
      </svg>
      {active && hover !== null ? (
        <div
          className="pointer-events-none absolute z-10 w-52 rounded-lg border border-line bg-surface p-3 text-[13px] shadow-lg"
          style={{
            left: Math.min(width - 216, Math.max(0, PAD.left + slot * hover + slot / 2 - 104)),
            top: Math.max(0, y((active.regularMinutes + active.overtimeMinutes) / 60) - 112),
          }}
        >
          <p className="mb-1.5 font-semibold">{fmtPeriod(active.period, granularity)}</p>
          <Row swatch="var(--series-1)" label="Regular" value={fmtDuration(active.regularMinutes)} />
          <Row swatch="var(--series-2)" label="Overtime" value={fmtDuration(active.overtimeMinutes)} />
          <div className="mt-1.5 border-t border-line pt-1.5">
            <Row swatch="transparent" label="Total" value={fmtDuration(active.regularMinutes + active.overtimeMinutes)} />
            <Row swatch="transparent" label="Late arrivals" value={String(active.lateArrivals)} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Row({ swatch, label, value }: { swatch: string; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-0.5">
      <span className="flex items-center gap-2 text-muted">
        <span className="size-2.5 rounded-sm" style={{ background: swatch }} />
        {label}
      </span>
      <span className="tabular font-medium">{value}</span>
    </div>
  );
}

/** Rect with rounded top corners only (data end), square at the baseline. */
function barPath(x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

function shortLabel(key: string, g: Granularity) {
  if (g === 'month') return new Date(`${key}-01T12:00:00`).toLocaleDateString('en-GB', { month: 'short' });
  const d = new Date(`${key}T12:00:00`);
  return g === 'week' ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' });
}

export function ChartLegend() {
  return (
    <div className="flex items-center gap-4 text-[13px] text-muted">
      <span className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-sm bg-series-1" /> Regular hours
      </span>
      <span className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-sm bg-series-2" /> Overtime
      </span>
    </div>
  );
}
