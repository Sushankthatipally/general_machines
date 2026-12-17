import type { Elevation } from "./data";
import { fmt } from "./data";

const W = 680;
const MAX_H = 300;
const TOP = 22;
const BOTTOM = 30;
const SIDE = 14;
const GAP = 46;
/** Space kept right of each view for the height label. */
const LABEL = 44;

interface Props {
  front: Elevation;
  side: Elevation;
  roadWidthM: number;
  roadName: string;
}

/** Front and side silhouettes of a design inside the legal envelope, at one scale. */
export function ElevationSvg({ front, side, roadWidthM, roadName }: Props) {
  // The envelope can run very high when no road limits it; draw up to twice the building, at least 30 m.
  const drawTop = Math.min(front.envelopeTopM, Math.max(front.heightM * 2, 30));
  const road = Math.max(roadWidthM, 0);
  const frontSpan = front.plot.to - front.plot.from;
  const sideSpan = side.plot.to - side.plot.from + road;
  const s = Math.min((W - 2 * SIDE - GAP - 2 * LABEL) / (frontSpan + sideSpan), (MAX_H - TOP - BOTTOM) / drawTop);
  const H = Math.round(drawTop * s + TOP + BOTTOM);
  const ground = H - BOTTOM;
  const used = (frontSpan + sideSpan) * s + GAP + 2 * LABEL;
  const x0 = (W - used) / 2;
  const frontX = (m: number) => x0 + (m - front.plot.from) * s;
  const sideX0 = x0 + frontSpan * s + LABEL + GAP;
  const sideX = (m: number) => sideX0 + (m - side.plot.from + road) * s;
  const y = (h: number) => ground - Math.min(h, drawTop) * s;
  const clipped = front.envelopeTopM > drawTop + 0.01;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Front and side views: the design is ${fmt(front.heightM, 1)} m tall, the legal envelope reaches ${fmt(front.envelopeTopM, 1)} m`}>
      <View
        e={front}
        X={frontX}
        y={y}
        ground={ground}
        title={`Front, from ${roadName}`}
        clipped={clipped}
      />
      <View e={side} X={sideX} y={y} ground={ground} title="Side, road on the left" clipped={clipped} />
      {road > 0 && (
        <g>
          <rect x={sideX(side.plot.from - road)} y={ground} width={road * s} height="6" fill="oklch(0.8 0.01 270)" />
          <text x={sideX(side.plot.from - road / 2)} y={ground + 18} textAnchor="middle" className="fill-[oklch(0.45_0.015_270)] text-[10px]">
            Road {fmt(road, road % 1 ? 1 : 0)} m
          </text>
        </g>
      )}
    </svg>
  );
}

function View({
  e,
  X,
  y,
  ground,
  title,
  clipped,
}: {
  e: Elevation;
  X: (m: number) => number;
  y: (h: number) => number;
  ground: number;
  title: string;
  clipped: boolean;
}) {
  const env = e.envelope.map(([m, h]) => `${X(m).toFixed(1)},${y(h).toFixed(1)}`).join(" ");
  const right = X(e.plot.to);
  const left = X(e.plot.from);
  const top = y(e.heightM);
  return (
    <g>
      <text x={left} y={14} className="fill-[oklch(0.3_0.015_270)] text-[11px] font-semibold">
        {title}
      </text>
      {e.envelope.length > 2 && (
        <polygon points={env} fill="color-mix(in oklch, var(--primary) 6%, transparent)" stroke="var(--primary)" strokeWidth="1.1" strokeDasharray="5 3.5" />
      )}
      {e.blocks.map((b, i) => (
        <rect
          key={i}
          x={X(b.from)}
          y={y(b.topM)}
          width={Math.max(0.5, X(b.to) - X(b.from))}
          height={Math.max(0.5, y(b.baseM) - y(b.topM))}
          fill={b.retail ? "#0e9f8a" : "color-mix(in oklch, var(--primary) 78%, white)"}
          stroke="white"
          strokeWidth="0.6"
        />
      ))}
      {/* Ground line across the plot. */}
      <line x1={left - 6} x2={right + 6} y1={ground} y2={ground} stroke="oklch(0.25 0.015 270)" strokeWidth="1.4" />
      {[left, right].map((px) => (
        <line key={px} x1={px} x2={px} y1={ground} y2={ground + 6} stroke="oklch(0.25 0.015 270)" strokeWidth="1" />
      ))}
      <text x={(left + right) / 2} y={ground + 18} textAnchor="middle" className="fill-[oklch(0.45_0.015_270)] text-[10px] tabular-nums">
        Plot {fmt(e.plot.to - e.plot.from, 1)} m
      </text>
      {/* Height of the design and the envelope top, right of the view. */}
      <g className="tabular-nums">
        <line x1={right + 8} x2={right + 14} y1={top} y2={top} stroke="var(--primary)" strokeWidth="1.2" />
        <text x={right + 17} y={top} dominantBaseline="central" className="fill-primary text-[10px] font-semibold">
          {fmt(e.heightM, 1)} m
        </text>
        {Math.abs(y(e.envelopeTopM) - top) > 12 && (
          <text x={right + 17} y={y(e.envelopeTopM)} dominantBaseline="central" className="fill-[oklch(0.5_0.015_270)] text-[10px]">
            {clipped ? `${fmt(e.envelopeTopM, 0)} m ↑` : `${fmt(e.envelopeTopM, 1)} m`}
          </text>
        )}
      </g>
    </g>
  );
}

export function ElevationLegend({ hasRetail }: { hasRetail: boolean }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
      <li className="flex items-center gap-1.5">
        <span className="inline-block h-3 w-4 rounded-[2px] bg-[color-mix(in_oklch,var(--primary)_78%,white)]" /> Design, one band per floor
      </li>
      {hasRetail && (
        <li className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-4 rounded-[2px] bg-[#0e9f8a]" /> Shops
        </li>
      )}
      <li className="flex items-center gap-1.5">
        <span className="inline-block h-3 w-4 rounded-[2px] border border-dashed border-primary" /> Legal envelope
      </li>
    </ul>
  );
}
