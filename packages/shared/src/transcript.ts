/** Parse WebVTT, SRT or plain transcripts into timed cues. Timing is only reported when present in the source. */
export interface TranscriptCue { start: number | null; end: number | null; text: string }

const TIME = /(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;

export function parseTimestamp(ts: string): number | null {
  const m = TIME.exec(ts.trim());
  if (!m) return null;
  const [, h, mi, s, ms] = m;
  return (Number(h ?? 0) * 3600) + Number(mi) * 60 + Number(s) + Number(ms.padEnd(3, "0")) / 1000;
}

export function detectTranscriptFormat(raw: string): "vtt" | "srt" | "plain" {
  if (/^﻿?WEBVTT/.test(raw.trimStart())) return "vtt";
  if (/^\d+\s*\r?\n\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->/m.test(raw)) return "srt";
  return "plain";
}

export function parseTranscript(raw: string, format: "auto" | "vtt" | "srt" | "plain" = "auto"): TranscriptCue[] {
  const fmt = format === "auto" ? detectTranscriptFormat(raw) : format;
  if (fmt === "plain") {
    return raw.split(/\n{2,}/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean).map((text) => ({ start: null, end: null, text }));
  }
  const cues: TranscriptCue[] = [];
  for (const block of raw.replace(/\r/g, "").split(/\n{2,}/)) {
    const lines = block.split("\n");
    const timingIdx = lines.findIndex((l) => l.includes("-->"));
    if (timingIdx === -1) continue;
    const [a, b] = lines[timingIdx].split("-->");
    const text = lines.slice(timingIdx + 1).join(" ").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    cues.push({ start: parseTimestamp(a), end: parseTimestamp(b ?? ""), text });
  }
  // Collapse rolling-caption duplicates (common in auto-captions).
  return cues.filter((c, i) => i === 0 || c.text !== cues[i - 1].text);
}

export const formatSeconds = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};

/** Render cues as compact "[m:ss] text" lines for the model, so it can cite real timestamps. */
export function cuesToPrompt(cues: TranscriptCue[]): string {
  return cues.map((c) => (c.start == null ? c.text : `[${formatSeconds(c.start)}] ${c.text}`)).join("\n");
}

export const hasTiming = (cues: TranscriptCue[]) => cues.some((c) => c.start != null);
