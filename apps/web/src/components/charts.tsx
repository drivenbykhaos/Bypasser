import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/** Measures an element's width so SVG charts stay crisp at any size. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** "Nice" axis maximum: the top of three ticks (0, half, max). Minute scales snap to clock-friendly steps. */
function niceMax(max: number, minutes = false) {
  if (max <= 0) return minutes ? 60 : 4;
  if (minutes) return 2 * ([5, 10, 15, 30, 45, 60, 90, 120, 180, 240, 360, 480].find((s) => 2 * s >= max) ?? Math.ceil(max / 120) * 60);
  const pow = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s * 2 >= max) ?? pow * 10;
  return step * 2;
}

/** Card with a title row, an optional link/action, and a chart ⇄ table toggle (the accessible view of every chart). */
export function ChartFrame({ title, icon, subtitle, actions, children, table, className = "" }: {
  title: string; icon?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; table?: ReactNode; className?: string;
}) {
  const [showTable, setShowTable] = useState(false);
  const id = useId();
  return (
    <section aria-labelledby={id} className={`card reveal flex flex-col p-5 ${className}`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-[10rem] flex-1">
          <h2 id={id} className="flex items-center gap-2 text-sm font-medium text-ink/90">{icon && <span className="text-muted [&>svg]:h-4 [&>svg]:w-4" aria-hidden>{icon}</span>}{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-faint">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {actions}
          {table && <button className="icon-btn h-8 w-8 border hairline" aria-pressed={showTable} aria-label={showTable ? `Show ${title} chart` : `Show ${title} as a table`} title={showTable ? "Show chart" : "Show table"} onClick={() => setShowTable(!showTable)}>
            {showTable ? <ChartIcon /> : <TableIcon />}</button>}
        </div>
      </div>
      <div className="min-h-0 flex-1">{showTable && table ? <div className="max-h-80 overflow-auto rounded-2xl border hairline">{table}</div> : children}</div>
    </section>
  );
}
const TableIcon = () => <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M3 15h18M9 4v16" /></svg>;
const ChartIcon = () => <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M3 17l5-6 4 3 5-7 4 4" /><path d="M3 21h18" /></svg>;

export function DataTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="w-full text-left text-sm">
      <thead className="sticky top-0 bg-[rgb(var(--c-surface))]"><tr>{head.map((h, i) => <th key={h} scope="col" className={`px-3 py-2 font-medium text-muted ${i ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="border-t hairline">{r.map((c, j) => <td key={j} className={`px-3 py-1.5 ${j ? "text-right tabular-nums" : ""}`}>{c}</td>)}</tr>)}</tbody>
    </table>
  );
}

/** Ranked horizontal bars with direct value labels (HTML, so text reflows and stays readable). */
export function BarList({ items, max, columns = 1 }: { items: { key: string; label: ReactNode; value: number; display: ReactNode; title?: string }[]; max?: number; columns?: 1 | 2 }) {
  const top = max ?? Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className={columns === 2 ? "grid gap-x-10 gap-y-3 md:grid-flow-col md:grid-cols-2" : "space-y-3"} style={columns === 2 ? { gridTemplateRows: `repeat(${Math.ceil(items.length / 2)}, auto)` } : undefined}>
      {items.map((it, i) => (
        <li key={it.key} title={it.title}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm"><span className="truncate">{it.label}</span><span className="shrink-0 tabular-nums text-muted">{it.display}</span></div>
          <div className="h-2 rounded-full" style={{ background: "var(--viz-empty)" }}>
            <div className="viz-hbar h-2 rounded-full" style={{ width: `${Math.max(it.value > 0 ? 2 : 0, (it.value / top) * 100)}%`, background: "var(--viz-series)", animationDelay: `${i * 50}ms` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Tiny 7-day column chart (HTML). Hover shows the value; screen readers get the full list. */
export function MiniBars({ days, format, label, height = 80 }: { days: { date: string; value: number }[]; format: (n: number) => string; label: string; height?: number }) {
  const max = Math.max(1, ...days.map((d) => d.value));
  const today = days.length - 1;
  const weekday = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString([], { weekday: "short" });
  return (
    <figure>
      <figcaption className="sr-only">{label}: {days.map((d) => `${weekday(d.date)} ${format(d.value)}`).join(", ")}</figcaption>
      <ol className="flex items-end gap-2" style={{ height }} aria-hidden>
        {days.map((d, i) => (
          <li key={d.date} className="group relative flex h-full flex-1 flex-col items-center justify-end" title={`${weekday(d.date)}: ${format(d.value)}`}>
            <span className="pointer-events-none absolute -top-4 whitespace-nowrap text-[10px] tabular-nums text-muted opacity-0 transition group-hover:opacity-100">{format(d.value)}</span>
            <span className="viz-bar w-full max-w-7 rounded-t-[4px] transition-[filter] group-hover:brightness-125"
              style={{ height: `${Math.max(d.value ? 6 : 2, (d.value / max) * 100)}%`, background: d.value ? "var(--viz-series)" : "var(--viz-empty)", animationDelay: `${i * 50}ms` }} />
          </li>
        ))}
      </ol>
      <div className="mt-1.5 flex gap-2 text-center text-[10px] text-faint" aria-hidden>
        {days.map((d, i) => <span key={d.date} className={`flex-1 ${i === today ? "font-semibold text-ink" : ""}`}>{i === today ? "Today" : weekday(d.date).slice(0, 2)}</span>)}
      </div>
    </figure>
  );
}

/** Smooth monotone path (Fritsch–Carlson), so the curve never overshoots the data. */
function smoothPath(pts: [number, number][]) {
  if (pts.length < 2) return pts.length ? `M${pts[0][0]},${pts[0][1]}` : "";
  const n = pts.length, dx: number[] = [], m: number[] = [], t: number[] = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; m[i] = (pts[i + 1][1] - pts[i][1]) / dx[i]; }
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C${pts[i][0] + h},${pts[i][1] + t[i] * h} ${pts[i + 1][0] - h},${pts[i + 1][1] - t[i + 1] * h} ${pts[i + 1][0]},${pts[i + 1][1]}`;
  }
  return d;
}

/** Single-series area chart: smooth 2px line, soft gradient fill, dotted backdrop, and a highlighted hover column. */
export function AreaChart({ data, format, label, height = 240, minutes = false }: {
  data: { key: string; label: string; short: string; value: number }[]; format: (v: number) => string; label: string; height?: number; minutes?: boolean;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hot, setHot] = useState<number | null>(null);
  const gid = useId().replace(/:/g, "");
  const left = 48, right = 8, bottom = 24, top = 34;
  const innerW = Math.max(0, width - left - right), innerH = height - bottom - top;
  const max = niceMax(Math.max(...data.map((d) => d.value)), minutes);
  const step = data.length > 1 ? innerW / (data.length - 1) : 0;
  const x = (i: number) => left + i * step;
  const y = (v: number) => top + innerH - (v / max) * innerH;
  const pts = data.map((d, i) => [x(i), y(d.value)] as [number, number]);
  const line = smoothPath(pts);
  const area = pts.length ? `${line} L${x(data.length - 1)},${top + innerH} L${left},${top + innerH} Z` : "";
  const labelEvery = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor(innerW / 60))));
  const total = data.reduce((s, d) => s + d.value, 0);
  const pick = (clientX: number) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box || !step) return;
    const i = Math.round((clientX - box.left - left) / step);
    setHot(i >= 0 && i < data.length ? i : null);
  };
  const colW = Math.max(14, Math.min(28, step * 0.7));
  const d = hot != null ? data[hot] : null;

  return (
    <div ref={ref} className="relative touch-pan-y select-none" style={{ height }}
      onPointerMove={(e) => pick(e.clientX)} onPointerDown={(e) => pick(e.clientX)} onPointerLeave={() => setHot(null)}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={`${label}: ${format(total)} in total over ${data.length} days`}>
          <defs>
            <linearGradient id={`fill${gid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--viz-series)" stopOpacity="0.38" />
              <stop offset="100%" stopColor="var(--viz-series)" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`col${gid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgb(var(--c-ink))" stopOpacity="0.16" />
              <stop offset="100%" stopColor="rgb(var(--c-ink))" stopOpacity="0.02" />
            </linearGradient>
            <pattern id={`dots${gid}`} width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.9" fill="var(--viz-grid)" /></pattern>
          </defs>
          <rect x={left} y={top} width={innerW} height={innerH} fill={`url(#dots${gid})`} />
          {[0, 0.5, 1].map((t) => (
            <g key={t}>
              {t === 0 && <line x1={left} x2={left + innerW} y1={y(0)} y2={y(0)} stroke="var(--viz-axis)" />}
              <text x={left - 10} y={y(max * t)} dy="0.32em" textAnchor="end" className="fill-[rgb(var(--c-faint))] text-[11px] tabular-nums">{format(max * t)}</text>
            </g>
          ))}
          {hot != null && <rect x={x(hot) - colW / 2} y={top - 6} width={colW} height={innerH + 6} rx={colW / 2} fill={`url(#col${gid})`} />}
          <path d={area} fill={`url(#fill${gid})`} className="animate-fade" />
          <path d={line} fill="none" stroke="var(--viz-series)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" pathLength={1}
            className="viz-draw" style={{ filter: "drop-shadow(0 4px 10px rgb(var(--c-accent) / 0.45))" }} />
          {hot != null && <circle cx={x(hot)} cy={y(data[hot].value)} r={5} fill="var(--viz-series)" stroke="rgb(var(--c-surface))" strokeWidth={2} />}
          {data.map((p, i) => (i === data.length - 1 || (i % labelEvery === 0 && data.length - 1 - i >= labelEvery)) ? (
            <text key={p.key} x={x(i)} y={height - 6} textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"}
              className={hot === i ? "fill-[rgb(var(--c-ink))] text-[11px]" : "fill-[rgb(var(--c-faint))] text-[11px]"}>{p.short}</text>
          ) : null)}
        </svg>
      )}
      {d && hot != null && (
        <div className="viz-tip !min-w-0 text-center" style={{ left: Math.min(Math.max(0, x(hot) - 52), Math.max(0, width - 104)), top: Math.max(0, y(d.value) - 62), width: 104 }}>
          <div className="font-display text-sm font-semibold text-ink tabular-nums">{format(d.value)}</div>
          <div className="text-[11px] text-muted">{d.label}</div>
        </div>
      )}
    </div>
  );
}

const HEAT_STEPS = ["var(--viz-0)", "var(--viz-1)", "var(--viz-2)", "var(--viz-4)", "var(--viz-5)"];
/**
 * Rounded-square heat grid: columns are weekdays, rows are 3-hour blocks. Sequential single hue in 5 steps,
 * empty cells recede to the surface; focusable cells announce their value.
 */
export function HeatGrid({ grid, days, rows }: { grid: number[][]; days: string[]; rows: string[] }) {
  const max = Math.max(0, ...grid.flat());
  const [hot, setHot] = useState<{ r: number; c: number } | null>(null);
  const level = (v: number) => (v <= 0 || max <= 0 ? -1 : Math.min(4, Math.floor((v / max) * 5 - 1e-9)));
  const v = hot ? grid[hot.r][hot.c] : 0;
  return (
    <div>
      <div className="mb-3 flex items-center justify-end gap-1.5 text-[11px] text-muted" aria-hidden>
        Less{["var(--viz-empty)", ...HEAT_STEPS].map((c) => <span key={c} className="viz-swatch h-2.5 w-2.5 rounded-[3px]" style={{ background: c }} />)}More
      </div>
      <div className="grid gap-[3px]" style={{ gridTemplateColumns: `38px repeat(${days.length}, minmax(0, 1fr))` }} onPointerLeave={() => setHot(null)} role="grid" aria-label="Activity by weekday and time of day">
        {grid.map((row, r) => (
          <div key={r} role="row" className="contents">
            <div className="pr-1.5 text-right text-[10px] leading-none text-faint self-center" role="rowheader">{rows[r]}</div>
            {row.map((n, c) => {
              const l = level(n);
              return <div key={c} role="gridcell" tabIndex={n > 0 ? 0 : -1} aria-label={`${days[c]} ${rows[r]}: ${n} ${n === 1 ? "activity" : "activities"}`}
                onPointerEnter={() => setHot({ r, c })} onFocus={() => setHot({ r, c })} onBlur={() => setHot(null)}
                className="viz-cell aspect-square max-h-9 w-full rounded-[7px]" style={{ background: l < 0 ? "var(--viz-empty)" : HEAT_STEPS[l], animationDelay: `${(r + c) * 25}ms` }} />;
            })}
          </div>
        ))}
        <div />
        {days.map((d) => <div key={d} className="pt-1.5 text-center text-[10px] text-faint">{d}</div>)}
      </div>
      <p className="mt-2 h-4 text-[11px] text-muted" aria-live="polite">{hot ? `${days[hot.c]} ${rows[hot.r]} · ${v} ${v === 1 ? "activity" : "activities"}` : ""}</p>
    </div>
  );
}

/** Ordered share bar with labelled percentages under each segment (2px surface gaps between fills). */
export function SplitBar({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return (
    <div>
      <div className="flex h-2 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.label} ${Math.round((p.value / total) * 100)}%`).join(", ")}>
        {parts.map((p, i) => p.value > 0 && <div key={p.label} className="viz-hbar viz-swatch h-full" style={{ flexGrow: p.value, flexBasis: 0, background: p.color, animationDelay: `${i * 80}ms` }} />)}
      </div>
      <div className="mt-2.5 grid gap-1" style={{ gridTemplateColumns: `repeat(${parts.length}, minmax(0, 1fr))` }} aria-hidden>
        {parts.map((p) => (
          <div key={p.label} className="min-w-0">
            <div className="font-display text-base font-semibold tabular-nums">{Math.round((p.value / total) * 100)}%</div>
            <div className="flex items-center gap-1 truncate text-[10px] text-muted"><span className="viz-swatch h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: p.color }} />{p.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Donut with a 2px surface gap between ordered segments, total in the centre, and a labelled legend. */
export function Donut({ parts, centre, sub, size = 150 }: { parts: { label: string; value: number; color: string }[]; centre: ReactNode; sub: string; size?: number }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const stroke = 16, r = (size - stroke) / 2, c = 2 * Math.PI * r, gap = total ? 3 : 0;
  let acc = 0;
  return (
    <div className="flex flex-wrap items-center gap-5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90" role="img" aria-label={parts.map((p) => `${p.label}: ${p.value}`).join(", ")}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--viz-empty)" strokeWidth={stroke} />
          {total > 0 && parts.map((p, i) => {
            const len = (p.value / total) * c;
            const el = p.value > 0 && <circle key={p.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth={stroke} strokeLinecap="butt"
              strokeDasharray={`${Math.max(0.5, len - gap)} ${c}`} strokeDashoffset={-acc} className="viz-arc" style={{ animationDelay: `${i * 90}ms` }} />;
            acc += len;
            return el;
          })}
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center"><div className="font-display text-2xl font-semibold tabular-nums leading-none">{centre}</div><div className="mt-1 text-[11px] text-muted">{sub}</div></div>
      </div>
      <ul className="min-w-[9rem] flex-1 space-y-1.5 text-xs">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2"><span className="viz-swatch h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: p.color }} /><span className="truncate text-muted">{p.label}</span><span className="ml-auto tabular-nums">{p.value}</span></li>
        ))}
      </ul>
    </div>
  );
}

/** Segmented semicircle gauge for a 0–100 score. */
export function Gauge({ value, label, sub, segments = 22 }: { value: number | null; label: string; sub: string; segments?: number }) {
  const w = 220, h = 124, cx = w / 2, cy = h - 6, r1 = 76, r2 = 100;
  const filled = value == null ? 0 : Math.round((value / 100) * segments);
  const seg = (i: number) => {
    const span = Math.PI / segments, pad = span * 0.18;
    const a0 = Math.PI + i * span + pad / 2, a1 = Math.PI + (i + 1) * span - pad / 2;
    const p = (a: number, r: number) => `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
    return `M${p(a0, r1)} L${p(a0, r2)} A${r2},${r2} 0 0 1 ${p(a1, r2)} L${p(a1, r1)} A${r1},${r1} 0 0 0 ${p(a0, r1)} Z`;
  };
  return (
    <div className="relative mx-auto w-full max-w-[260px]">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label={`${label}: ${value == null ? "no data" : `${value}%`}`}>
        {Array.from({ length: segments }, (_, i) => (
          <path key={i} d={seg(i)} fill={i < filled ? "var(--viz-series)" : "var(--viz-empty)"} className={i < filled ? "viz-seg" : ""}
            style={{ animationDelay: `${i * 30}ms`, opacity: i < filled ? 0.55 + 0.45 * (i / Math.max(1, filled)) : 1 }} />
        ))}
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        <div className="font-display text-3xl font-semibold tabular-nums leading-none">{value == null ? "—" : `${value}%`}</div>
        <div className="mt-1 text-[11px] text-muted">{sub}</div>
      </div>
    </div>
  );
}
