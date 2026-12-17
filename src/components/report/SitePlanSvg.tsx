import type { Pt2, SitePlan } from "./data";
import { fmt } from "./data";

const W = 640;
const PAD = 34;

/** Site plan drawn from the engine output: the main road at the bottom, north arrow, scale bar. */
export function SitePlanSvg({ plan, maxHeight = 420 }: { plan: SitePlan; maxHeight?: number }) {
  const { minU, maxU, minV, maxV } = plan.bounds;
  const s = Math.min((W - 2 * PAD) / (maxU - minU || 1), (maxHeight - 2 * PAD) / (maxV - minV || 1));
  const H = Math.round((maxV - minV) * s + 2 * PAD);
  // Centre the drawing horizontally.
  const ox = (W - (maxU - minU) * s) / 2;
  const x = (p: Pt2) => ox + (p.u - minU) * s;
  const y = (p: Pt2) => PAD + (maxV - p.v) * s;
  const path = (ring: Pt2[]) => `M${ring.map((p) => `${x(p).toFixed(1)},${y(p).toFixed(1)}`).join("L")}Z`;

  const n = plan.plot.length;
  const edges = plan.plot.map((a, i) => {
    const b = plan.plot[(i + 1) % n];
    return { a, b, len: Math.hypot(b.u - a.u, b.v - a.v), i };
  });
  const cu = plan.plot.reduce((t, p) => t + p.u, 0) / n;
  const cv = plan.plot.reduce((t, p) => t + p.v, 0) / n;

  // Scale bar: a round length near a fifth of the drawing.
  const target = (maxU - minU) / 5;
  const bar = [5, 10, 20, 25, 50, 100].find((m) => m >= target) ?? 100;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Site plan of the plot with its road, setback line and the selected design's footprint">
      <defs>
        <pattern id="plan-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" stroke="oklch(0.75 0.01 270)" strokeWidth="1" />
        </pattern>
      </defs>
      {plan.roads.map((r) => (
        <g key={r.edgeIndex}>
          <path d={path(r.band)} fill="oklch(0.93 0.006 95)" stroke="oklch(0.8 0.01 270)" strokeWidth="0.8" />
          <text
            x={x(r.label.at)}
            y={y(r.label.at)}
            transform={`rotate(${r.label.angleDeg} ${x(r.label.at)} ${y(r.label.at)})`}
            textAnchor="middle"
            dominantBaseline="central"
            className="fill-[oklch(0.42_0.015_270)] text-[11px] font-medium"
          >
            {r.label.text}
          </text>
        </g>
      ))}
      <path d={path(plan.plot)} fill="oklch(0.985 0.004 95)" stroke="oklch(0.25 0.015 270)" strokeWidth="1.6" strokeLinejoin="round" />
      {plan.buildable.map((ring, i) => (
        <path key={`b${i}`} d={path(ring)} fill="url(#plan-hatch)" stroke="var(--primary)" strokeWidth="1.1" strokeDasharray="5 4" opacity="0.9" />
      ))}
      {plan.footprint.map((ring, i) => (
        <path key={`f${i}`} d={path(ring)} fill="color-mix(in oklch, var(--primary) 22%, white)" stroke="var(--primary)" strokeWidth="1.4" />
      ))}
      {/* Edge lengths, set just outside each edge. */}
      {edges.map(({ a, b, len, i }) => {
        const mx = (a.u + b.u) / 2;
        const my = (a.v + b.v) / 2;
        let nu = -(b.v - a.v);
        let nv = b.u - a.u;
        const L = Math.hypot(nu, nv) || 1;
        nu /= L;
        nv /= L;
        if ((cu - mx) * nu + (cv - my) * nv > 0) {
          nu = -nu;
          nv = -nv;
        }
        const onRoad = plan.roads.some((r) => r.edgeIndex === i);
        const off = (onRoad ? -9 : 11) / s;
        const at = { u: mx + nu * off, v: my + nv * off };
        let ang = (Math.atan2(-(b.v - a.v), b.u - a.u) * 180) / Math.PI;
        if (ang > 90) ang -= 180;
        if (ang < -90) ang += 180;
        return (
          <text
            key={`e${i}`}
            x={x(at)}
            y={y(at)}
            transform={`rotate(${ang} ${x(at)} ${y(at)})`}
            textAnchor="middle"
            dominantBaseline="central"
            className="fill-[oklch(0.35_0.015_270)] text-[10px] tabular-nums"
          >
            {fmt(len, 1)} m
          </text>
        );
      })}
      {/* North arrow, top right. */}
      <g transform={`translate(${W - 26} 26) rotate(${plan.northDeg})`}>
        <circle r="13" fill="white" stroke="oklch(0.85 0.01 270)" />
        <path d="M0,-9 L4.5,5 L0,2.5 L-4.5,5 Z" fill="oklch(0.25 0.015 270)" />
        <text y="-15.5" textAnchor="middle" className="fill-[oklch(0.25_0.015_270)] text-[9px] font-semibold" transform={`rotate(${-plan.northDeg} 0 -15.5)`}>
          N
        </text>
      </g>
      {/* Scale bar, bottom left. */}
      <g transform={`translate(12 ${H - 12})`}>
        <rect width={bar * s} height="4" y="-4" fill="oklch(0.25 0.015 270)" />
        <rect width={(bar * s) / 2} height="4" y="-4" fill="white" stroke="oklch(0.25 0.015 270)" strokeWidth="0.8" />
        <text x={bar * s + 6} y="0" className="fill-[oklch(0.35_0.015_270)] text-[10px]">
          {bar} m
        </text>
      </g>
    </svg>
  );
}

export function PlanLegend({ hasFootprint }: { hasFootprint: boolean }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
      <li className="flex items-center gap-1.5">
        <span className="inline-block size-3 rounded-[3px] border-[1.5px] border-[oklch(0.25_0.015_270)] bg-white" /> Plot boundary
      </li>
      <li className="flex items-center gap-1.5">
        <span className="inline-block size-3 rounded-[3px] border border-dashed border-primary" /> Buildable area after setbacks
      </li>
      {hasFootprint && (
        <li className="flex items-center gap-1.5">
          <span className="inline-block size-3 rounded-[3px] border border-primary bg-primary/25" /> Selected design, ground floor
        </li>
      )}
      <li className="flex items-center gap-1.5">
        <span className="inline-block size-3 rounded-[3px] border border-[oklch(0.8_0.01_270)] bg-[oklch(0.93_0.006_95)]" /> Public road
      </li>
    </ul>
  );
}
