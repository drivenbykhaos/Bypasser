import { useRef, useState } from "react";
import { Crop, Undo2 } from "lucide-react";

export type Rect = { x: number; y: number; w: number; h: number };

/** Drag over the screenshot to select a region (coordinates normalised 0..1). Keyboard users can analyse the full image. */
export function RegionSelect({ src, onSelect, selection }: { src: string; selection: Rect | null; onSelect: (r: Rect | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ x0: number; y0: number } | null>(null);
  const [live, setLive] = useState<Rect | null>(null);
  const pos = (e: React.PointerEvent) => {
    const b = box.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), y: Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)) };
  };
  const r = live ?? selection;
  return (
    <div className="space-y-2">
      <div ref={box} className="relative cursor-crosshair touch-none select-none overflow-hidden rounded-xl border hairline"
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); const p = pos(e); setDrag({ x0: p.x, y0: p.y }); setLive({ x: p.x, y: p.y, w: 0, h: 0 }); }}
        onPointerMove={(e) => { if (!drag) return; const p = pos(e); setLive({ x: Math.min(p.x, drag.x0), y: Math.min(p.y, drag.y0), w: Math.abs(p.x - drag.x0), h: Math.abs(p.y - drag.y0) }); }}
        onPointerUp={() => { if (live && live.w > 0.02 && live.h > 0.02) onSelect(live); setDrag(null); setLive(null); }}>
        <img src={src} alt="Captured screenshot. Drag to select a region." className="block w-full" draggable={false} />
        {r && r.w > 0 && (
          <>
            <div className="pointer-events-none absolute inset-0 bg-black/45" style={{ clipPath: `polygon(0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${r.x * 100}% ${r.y * 100}%, ${r.x * 100}% ${(r.y + r.h) * 100}%, ${(r.x + r.w) * 100}% ${(r.y + r.h) * 100}%, ${(r.x + r.w) * 100}% ${r.y * 100}%, ${r.x * 100}% ${r.y * 100}%)`, clipRule: "evenodd" }} />
            <div className="pointer-events-none absolute rounded-md border-2 border-accent shadow-glow" style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }} />
          </>
        )}
      </div>
      <div className="flex items-center gap-2 text-xs text-muted">
        <Crop className="h-3.5 w-3.5" aria-hidden /> {selection ? "Region selected — only this part will be analysed." : "Drag on the image to analyse just one region, or analyse the whole capture."}
        {selection && <button className="btn-ghost ml-auto px-2 py-1 text-xs" onClick={() => onSelect(null)}><Undo2 className="h-3.5 w-3.5" /> Clear region</button>}
      </div>
    </div>
  );
}
