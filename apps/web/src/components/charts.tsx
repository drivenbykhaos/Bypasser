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

export function ChartFrame({ title, subtitle, actions, children, table, className = "" }: {
  title: string; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; table?: ReactNode; className?: string;
}) {
  const [showTable, setShowTable] = useState(false);
  const id = useId();
  return (
    <section aria-labelledby={id} className={`card reveal p-5 sm:p-6 ${className}`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-[14rem] flex-1">
          <h2 id={id} className="font-display text-lg font-medium">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
          {table && <button className="btn-ghost !px-3 !py-1.5 text-xs" aria-pressed={showTable} onClick={() => setShowTable(!showTable)}>{showTable ? "Show chart" : "Show table"}</button>}
        </div>
      </div>
      {showTable && table ? <div className="max-h-80 overflow-auto rounded-2xl border hairline">{table}</div> : children}
    </section>
  );
}

export function DataTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="w-full text-left text-sm">
      <thead className="sticky top-0 bg-[rgb(var(--c-surface))]"><tr>{head.map((h, i) => <th key={h} scope="col" className={`px-3 py-2 font-medium text-muted ${i ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="border-t hairline">{r.map((c, j) => <td key={j} className={`px-3 py-1.5 ${j ? "text-right tabular-nums" : ""}`}>{c}</td>)}</tr>)}</tbody>
    </table>
  );
}

/** Single-series column chart over time with a hover/touch tooltip. */
export function ColumnChart({ data, format, label, height = 220, minutes = false }: {
  data: { key: string; label: string; short: string; value: number }[]; format: (v: number) => string; label: string; height?: number; minutes?: boolean;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hot, setHot] = useState<number | null>(null);
  const left = 52, bottom = 22, top = 8;
  const innerW = Math.max(0, width - left), innerH = height - bottom - top;
  const max = niceMax(Math.max(...data.map((d) => d.value)), minutes);
  const step = data.length ? innerW / data.length : 0;
  const gap = step > 8 ? 2 : 1;
  const barW = Math.max(1, step - gap);
  const y = (v: number) => top + innerH - (v / max) * innerH;
  const labelEvery = Math.ceil(data.length / Math.max(1, Math.floor(innerW / 56)));
  const total = data.reduce((s, d) => s + d.value, 0);

  const pick = (clientX: number) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box || !step) return;
    const i = Math.floor((clientX - box.left - left) / step);
    setHot(i >= 0 && i < data.length ? i : null);
  };
  const r = Math.min(4, barW / 2);
  const bar = (x: number, h: number) => h <= 0 ? "" : h < r
    ? `M${x},${top + innerH} v${-h} h${barW} v${h} Z`
    : `M${x},${top + innerH} v${-(h - r)} q0,${-r} ${r},${-r} h${barW - 2 * r} q${r},0 ${r},${r} v${h - r} Z`;
  const d = hot != null ? data[hot] : null;

  return (
    <div ref={ref} className="relative select-none" style={{ height }}
      onPointerMove={(e) => pick(e.clientX)} onPointerDown={(e) => pick(e.clientX)} onPointerLeave={() => setHot(null)}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={`${label}: ${format(total)} total over ${data.length} days`} className={hot != null ? "viz-dim" : ""}>
          {[0, 0.5, 1].map((t) => (
            <g key={t}>
              <line x1={left} x2={width} y1={y(max * t)} y2={y(max * t)} stroke={t === 0 ? "var(--viz-axis)" : "var(--viz-grid)"} />
              <text x={left - 8} y={y(max * t)} dy="0.32em" textAnchor="end" className="fill-[rgb(var(--c-faint))] text-[11px] tabular-nums">{format(max * t)}</text>
            </g>
          ))}
          {data.map((p, i) => (
            <path key={p.key} d={bar(left + i * step + gap / 2, ((p.value / max) * innerH))} fill="var(--viz-series)"
              className={`viz-bar ${hot === i ? "viz-hot" : ""}`} style={{ animationDelay: `${Math.min(i * 12, 400)}ms` }} />
          ))}
          {data.map((p, i) => (i % labelEvery === 0 || i === data.length - 1) && (data.length - 1 - i >= labelEvery / 2 || i === data.length - 1) ? (
            <text key={p.key} x={left + i * step + step / 2} y={height - 6} textAnchor="middle" className="fill-[rgb(var(--c-faint))] text-[11px]">{p.short}</text>
          ) : null)}
        </svg>
      )}
      {d && hot != null && (
        <div className="viz-tip" style={{ left: Math.min(Math.max(0, left + hot * step + step / 2 - 60), Math.max(0, width - 130)), top: Math.max(0, y(d.value) - 58) }}>
          <div className="text-muted">{d.label}</div>
          <div className="mt-0.5 flex items-center gap-1.5 font-medium text-ink"><span className="viz-swatch h-2.5 w-2.5 rounded-sm" style={{ background: "var(--viz-series)" }} />{format(d.value)}</div>
        </div>
      )}
    </div>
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

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const hourLabel = (h: number) => new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: "numeric" });

/** Weekday × hour grid. Sequential single hue, quantized into 5 steps; empty cells recede to the surface. */
export function Heatmap({ grid }: { grid: number[][] }) {
  const max = Math.max(0, ...grid.flat());
  const [hot, setHot] = useState<{ d: number; h: number } | null>(null);
  const level = (v: number) => (v <= 0 || max <= 0 ? -1 : Math.min(4, Math.floor((v / max) * 5 - 1e-9)));
  const steps = ["var(--viz-0)", "var(--viz-1)", "var(--viz-2)", "var(--viz-4)", "var(--viz-5)"];
  const v = hot ? grid[hot.d][hot.h] : 0;
  return (
    <div className="relative">
      <div className="overflow-x-auto pb-1">
        <div className="grid min-w-[560px] gap-[2px]" style={{ gridTemplateColumns: "36px repeat(24, minmax(0, 1fr))" }} onPointerLeave={() => setHot(null)}>
          {grid.map((row, d) => [
            <div key={`l${d}`} className="pr-2 text-right text-[11px] leading-[18px] text-faint">{DAYS[d]}</div>,
            ...row.map((n, h) => {
              const l = level(n);
              return (
                <div key={`${d}-${h}`} tabIndex={n > 0 ? 0 : -1} role="gridcell" aria-label={`${DAYS[d]} ${hourLabel(h)}: ${n} ${n === 1 ? "activity" : "activities"}`}
                  onPointerEnter={() => setHot({ d, h })} onFocus={() => setHot({ d, h })} onBlur={() => setHot(null)}
                  className="viz-cell relative h-[18px] rounded-[4px]" style={{ background: l < 0 ? "var(--viz-empty)" : steps[l] }} />
              );
            }),
          ])}
          <div />
          {Array.from({ length: 24 }, (_, h) => <div key={h} className="pt-1 text-center text-[10px] text-faint">{h % 6 === 0 ? hourLabel(h) : ""}</div>)}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 text-xs text-muted">
        <span aria-live="polite">{hot ? `${DAYS[hot.d]} ${hourLabel(hot.h)} · ${v} ${v === 1 ? "activity" : "activities"}` : "Hover or focus a cell for details"}</span>
        <span className="flex items-center gap-1.5" aria-hidden>Less{["var(--viz-empty)", ...steps].map((c) => <span key={c} className="viz-swatch h-3 w-3 rounded-[3px]" style={{ background: c }} />)}More</span>
      </div>
    </div>
  );
}

/** One horizontal bar split into ordered segments (2px surface gaps), with a legend that carries names and counts. */
export function SegmentBar({ segments }: { segments: { label: string; value: number; color: string }[] }) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  return (
    <div>
      <div className="flex h-4 w-full gap-[2px] overflow-hidden rounded-[6px]" role="img" aria-label={segments.map((s) => `${s.label}: ${s.value}`).join(", ")}>
        {total === 0 ? <div className="flex-1" style={{ background: "var(--viz-empty)" }} /> :
          segments.filter((s) => s.value > 0).map((s, i) => <div key={s.label} className="viz-hbar viz-swatch h-full" style={{ flexGrow: s.value, flexBasis: 0, minWidth: 4, background: s.color, animationDelay: `${i * 60}ms` }} title={`${s.label}: ${s.value}`} />)}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-3">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-2"><span className="viz-swatch h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: s.color }} /><span className="truncate text-muted">{s.label}</span><span className="ml-auto tabular-nums">{s.value}</span></li>
        ))}
      </ul>
    </div>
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
