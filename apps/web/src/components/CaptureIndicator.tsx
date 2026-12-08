import { Radio } from "lucide-react";

/** Always-visible indicator while Sentrix holds a screen-capture stream. */
export function CaptureIndicator({ active, onStop }: { active: boolean; onStop: () => void }) {
  if (!active) return null;
  return (
    <div role="status" className="fixed left-1/2 top-3 z-[70] flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-danger/40 bg-surface/95 px-3.5 py-1.5 text-sm shadow-card backdrop-blur animate-rise">
      <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full rounded-full bg-danger opacity-75" style={{ animation: "pulse-ring 1.4s ease-out infinite" }} /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-danger" /></span>
      <Radio className="h-3.5 w-3.5 text-danger" aria-hidden />
      Sentrix is capturing your screen
      <button className="btn-danger px-2 py-0.5 text-xs" onClick={onStop}>Stop</button>
    </div>
  );
}
