import { useMemo, useState } from "react";
import { Star } from "lucide-react";
import { LANGUAGES, searchLanguages } from "@sentrix/shared";
import { useApp } from "../lib/state";

/** Searchable language picker with favorites pinned on top. */
export function LanguageSelect({ value, onChange, label, allowAuto }: { value: string; onChange: (v: string) => void; label: string; allowAuto?: boolean }) {
  const { settings } = useApp();
  const [q, setQ] = useState("");
  const favs = settings.translate.favorites;
  const list = useMemo(() => {
    const found = searchLanguages(q);
    return [...found.filter((l) => favs.includes(l.code)), ...found.filter((l) => !favs.includes(l.code))];
  }, [q, favs]);
  const id = `lang-${label.replace(/\W/g, "")}`;
  return (
    <div className="flex items-center gap-1.5">
      <label className="sr-only" htmlFor={id}>{label}</label>
      <input aria-label={`Search ${label}`} className="input w-24 py-1.5 text-xs" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
      <select id={id} className="input w-auto py-1.5 text-sm" value={value} onChange={(e) => onChange(e.target.value)}>
        {allowAuto && <option value="auto">Detect language</option>}
        {list.map((l) => <option key={l.code} value={l.code}>{favs.includes(l.code) ? "★ " : ""}{l.name} — {l.native}</option>)}
        {!list.some((l) => l.code === value) && value !== "auto" && <option value={value}>{LANGUAGES.find((l) => l.code === value)?.name ?? value}</option>}
      </select>
    </div>
  );
}

export function FavoriteToggle({ code }: { code: string }) {
  const { settings, updateSettings } = useApp();
  const favs = settings.translate.favorites;
  const on = favs.includes(code);
  return (
    <button className="icon-btn h-8 w-8" aria-pressed={on} aria-label={on ? "Remove from favorite languages" : "Add to favorite languages"}
      onClick={() => updateSettings({ translate: { favorites: on ? favs.filter((f) => f !== code) : [...favs, code].slice(-30) } })}>
      <Star className={`h-4 w-4 ${on ? "fill-current text-warn" : ""}`} />
    </button>
  );
}
