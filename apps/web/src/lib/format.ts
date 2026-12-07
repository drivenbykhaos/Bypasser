/** 95 → "1h 35m", 40 → "40m". */
export const fmtMinutes = (m: number) => (m < 60 ? `${Math.round(m)}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${Math.round(m % 60)}m` : ""}`);
export const fmtInt = (n: number) => Math.round(n).toLocaleString();
/** Percent change, or null when there's no previous value to compare with. */
export const pctChange = (now: number, prev: number) => (prev === 0 ? null : Math.round(((now - prev) / prev) * 100));
