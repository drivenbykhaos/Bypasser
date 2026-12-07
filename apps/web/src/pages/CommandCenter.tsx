import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Activity, Check, Download, Eye, KeyRound, Keyboard, Link2, Palette, Plug, Shield, SlidersHorizontal, Sparkles, Trash2, Wand2 } from "lucide-react";
import { PERSONALITIES, type SkillDefinition } from "@sentrix/shared";
import { api, errorMessage } from "../lib/api";
import { ACCENT_PRESETS, contrastRatio, hexToRgb } from "../lib/color";
import { copyText, useLoad } from "../lib/hooks";
import { desktop, useUpdateStatus, type UpdateStatus } from "../lib/desktop";
import { useApp } from "../lib/state";
import { ErrorBanner, Notice, PageHeader, Segmented, Switch } from "../components/ui";

const TABS = [
  ["providers", "Providers & keys", KeyRound], ["routing", "Models & routing", SlidersHorizontal], ["appearance", "Appearance", Palette],
  ["assistant", "Assistant", Sparkles], ["privacy", "Privacy & data", Shield], ["capture", "Capture & overlay", Eye],
  ["writing", "Write & Translate", Wand2], ["shortcuts", "Shortcuts", Keyboard], ["skills", "Skills", Plug],
  ["extension", "Browser extension", Link2], ["usage", "Usage", Activity], ["monitoring", "Monitoring status", Shield],
  ["updates", "Updates", Download],
] as const;
type Tab = (typeof TABS)[number][0];

export default function CommandCenter() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t[0] === params.get("tab"))?.[0] ?? "providers") as Tab;
  return (
    <div className="pb-6">
      <PageHeader icon={<SlidersHorizontal className="h-5 w-5" />} title="Command Center" subtitle="Providers, models, privacy, appearance and everything else, in one place." />
      <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
        <nav aria-label="Settings sections" className="card h-fit p-2">
          {TABS.map(([id, label, Icon]) => (
            <button key={id} onClick={() => setParams({ tab: id })} aria-current={tab === id ? "page" : undefined}
              className={`flex w-full items-center gap-2.5 rounded-2xl px-3 py-2 text-left text-sm transition ${tab === id ? "chip-active" : "text-muted hover:bg-[var(--glass-strong)] hover:text-ink"}`}>
              <Icon className="h-4 w-4" aria-hidden /> {label}
            </button>))}
        </nav>
        <div className="card animate-fade space-y-5 p-6" key={tab}>
          {tab === "providers" && <Providers />}{tab === "routing" && <Routing />}{tab === "appearance" && <Appearance />}
          {tab === "assistant" && <AssistantSettings />}{tab === "privacy" && <Privacy />}{tab === "capture" && <CaptureSettings />}
          {tab === "writing" && <Writing />}{tab === "shortcuts" && <Shortcuts />}{tab === "skills" && <Skills />}
          {tab === "extension" && <Extension />}{tab === "usage" && <Usage />}{tab === "monitoring" && <Monitoring />}{tab === "updates" && <Updates />}
        </div>
      </div>
    </div>
  );
}

const H = ({ children, sub }: { children: string; sub?: string }) => <div><h2 className="font-display text-xl font-medium">{children}</h2>{sub && <p className="mt-1 text-sm text-muted">{sub}</p>}</div>;

function Providers() {
  const { providers, refreshProviders, toast } = useApp();
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const NAMES: Record<string, string> = { anthropic: "Anthropic (Claude)", openai: "OpenAI", "openai-compatible": "OpenAI-compatible endpoint" };
  const act = async (id: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(id); setError(null);
    try { await fn(); await refreshProviders(); toast(ok, "success"); } catch (e) { setError(errorMessage(e)); } finally { setBusy(null); }
  };
  return (<>
    <H sub="Keys are encrypted on this computer and never sent back to the browser — you only see a masked hint.">Providers & API keys</H>
    <ErrorBanner message={error} onDismiss={() => setError(null)} />
    {providers?.providers.map((p) => (
      <div key={p.id} className="rounded-2xl border hairline p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{NAMES[p.id] ?? p.id}</span>
          {p.configured ? <span className="chip py-0.5 text-ok"><Check className="h-3 w-3" aria-hidden /> {p.hint} · {p.source === "env" ? "from environment" : "saved"}</span> : <span className="chip py-0.5">Not configured</span>}
        </div>
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); act(p.id, () => api.put(`/api/keys/${p.id}`, { value: values[p.id] }), "Key saved").then(() => setValues({ ...values, [p.id]: "" })); }}>
          <input type="password" autoComplete="off" spellCheck={false} aria-label={`${NAMES[p.id]} API key`} className="input min-w-[220px] flex-1" placeholder={p.configured ? "Replace key" : "Paste API key"} value={values[p.id] ?? ""} onChange={(e) => setValues({ ...values, [p.id]: e.target.value })} />
          <button className="btn-primary" disabled={busy === p.id || (values[p.id] ?? "").length < 8}>Save</button>
          {p.configured && <>
            <button type="button" className="btn-outline" disabled={busy === p.id} onClick={() => act(p.id, () => api.post(`/api/keys/${p.id}/test`), "Connection works")}>Test</button>
            {p.source === "vault" && <button type="button" className="btn-danger" onClick={() => confirm("Remove this key?") && act(p.id, () => api.del(`/api/keys/${p.id}`), "Key removed")}>Remove</button>}
          </>}
        </form>
      </div>))}
    <OpenAICompat />
    <Notice>Get an Anthropic key at console.anthropic.com and an OpenAI key at platform.openai.com. Usage is billed by the provider.</Notice>
  </>);
}

function OpenAICompat() {
  const { settings, updateSettings, toast } = useApp();
  const [url, setUrl] = useState(settings.openaiBaseUrl);
  const [models, setModels] = useState(settings.openaiCompatibleModels.join(", "));
  return (
    <form className="space-y-2 rounded-2xl border hairline p-4" onSubmit={async (e) => { e.preventDefault(); try { await updateSettings({ openaiBaseUrl: url.trim(), openaiCompatibleModels: models.split(",").map((m) => m.trim()).filter(Boolean) }); toast("Saved", "success"); } catch (err) { toast(errorMessage(err), "error"); } }}>
      <div className="font-medium">OpenAI-compatible endpoint (optional)</div>
      <label className="label" htmlFor="oc-url">Base URL</label><input id="oc-url" className="input" placeholder="https://example.com/v1" value={url} onChange={(e) => setUrl(e.target.value)} />
      <label className="label" htmlFor="oc-models">Model IDs (comma separated)</label><input id="oc-models" className="input" value={models} onChange={(e) => setModels(e.target.value)} />
      <button className="btn-outline">Save endpoint</button>
    </form>
  );
}

function Routing() {
  const { settings, updateSettings, providers } = useApp();
  if (!providers) return null;
  return (<>
    <H sub="Auto-routing picks the right model for each job. Override any capability below.">Models & routing</H>
    <Switch checked={settings.autoRouting} onChange={(v) => updateSettings({ autoRouting: v })} label="Automatic model routing" description="Uses fast models for quick tasks and stronger models for reasoning." />
    <div className="grid gap-3 sm:grid-cols-2">
      {Object.entries(providers.capabilities).map(([cap, label]) => (
        <div key={cap}><label className="label" htmlFor={`route-${cap}`}>{label}</label>
          <select id={`route-${cap}`} className="input" value={settings.routing[cap] ?? ""} onChange={(e) => updateSettings({ routing: { ...settings.routing, [cap]: e.target.value } })}>
            {providers.models.filter((m) => m.capabilities.includes(cap as never)).map((m) => <option key={m.id} value={m.id}>{m.label}{m.available ? "" : " (no key)"}</option>)}
          </select></div>))}
    </div>
  </>);
}

function Appearance() {
  const { settings, updateSettings } = useApp();
  const [custom, setCustom] = useState(settings.accent);
  const ratio = contrastRatio(hexToRgb(settings.accent), [255, 255, 255]);
  return (<>
    <H sub="Default palette: Obsidian Black, Blood Red and Gunmetal Silver on glass.">Appearance</H>
    <Segmented label="Theme" value={settings.theme} onChange={(v) => updateSettings({ theme: v })} options={[{ value: "dark", label: "Dark" }, { value: "light", label: "Light" }, { value: "system", label: "System" }]} />
    <div>
      <div className="label">Accent</div>
      <div className="flex flex-wrap gap-2">{ACCENT_PRESETS.map((p) => (
        <button key={p.hex} onClick={() => updateSettings({ accent: p.hex })} aria-pressed={settings.accent.toLowerCase() === p.hex} className={`chip gap-2 py-1.5 ${settings.accent.toLowerCase() === p.hex ? "border-[rgb(var(--c-ember))] text-ink" : ""}`}>
          <span className="h-4 w-4 rounded-full border border-white/20" style={{ background: p.hex }} aria-hidden /> {p.name}</button>))}
        <label className="chip gap-2 py-1.5"><input type="color" aria-label="Custom accent" value={custom} onChange={(e) => setCustom(e.target.value)} onBlur={() => updateSettings({ accent: custom })} className="h-4 w-4 cursor-pointer rounded-full border-0 bg-transparent p-0" /> Custom</label>
      </div>
      <p className="mt-2 text-xs text-faint">Button text contrast with this accent: {Math.max(ratio, contrastRatio(hexToRgb(settings.accent), [12, 10, 18])).toFixed(1)}:1 {ratio >= 4.5 || contrastRatio(hexToRgb(settings.accent), [12, 10, 18]) >= 4.5 ? "(passes WCAG AA)" : "(below AA — choose a darker or lighter accent)"}</p>
    </div>
    <Switch checked={settings.reduceMotion} onChange={(v) => updateSettings({ reduceMotion: v })} label="Reduce motion" description="Turns off animations. Your system setting is also respected." />
  </>);
}

function AssistantSettings() {
  const { settings, updateSettings } = useApp();
  const [draft, setDraft] = useState({ customInstructions: settings.customInstructions, learningPreferences: settings.learningPreferences, currentAssignment: settings.currentAssignment });
  return (<>
    <H sub="Choose how Sentrix talks to you and what it should know.">Assistant</H>
    <div className="grid gap-2 sm:grid-cols-2">{PERSONALITIES.map((p) => (
      <button key={p.id} onClick={() => updateSettings({ personality: p.id })} aria-pressed={settings.personality === p.id} className={`rounded-2xl border p-3 text-left transition ${settings.personality === p.id ? "border-[rgb(var(--c-ember)/0.6)] bg-accent/[0.14]" : "hairline hover:bg-[var(--glass-strong)]"}`}>
        <div className="font-medium">{p.name}</div><div className="text-xs text-muted">{p.prompt}</div></button>))}</div>
    {([["customInstructions", "Custom instructions", 4000], ["learningPreferences", "Learning preferences", 2000], ["currentAssignment", "Current assignment context", 2000]] as const).map(([k, l, max]) => (
      <div key={k}><label className="label" htmlFor={k}>{l}</label><textarea id={k} rows={3} maxLength={max} className="input" value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} onBlur={() => updateSettings({ [k]: draft[k] })} /></div>))}
    <Switch checked={settings.teachFirstOnAssessments} onChange={(v) => updateSettings({ teachFirstOnAssessments: v })} label="Teach first on likely-graded work" description="Explain the concept before showing the answer. Your school’s rules still apply." />
  </>);
}

function Privacy() {
  const { settings, updateSettings, toast } = useApp();
  const memory = useLoad(() => api.get<{ id: string; content: string; created_at: string }[]>("/api/memory"));
  return (<>
    <H sub="Everything is stored locally. Screenshots are never saved.">Privacy & data</H>
    <Switch checked={settings.saveHistory} onChange={(v) => updateSettings({ saveHistory: v })} label="Save conversation history" />
    <div className="flex items-center gap-3"><label className="text-sm" htmlFor="retention">Delete history older than</label>
      <select id="retention" className="input w-auto" value={settings.historyRetentionDays} onChange={(e) => updateSettings({ historyRetentionDays: Number(e.target.value) })}>
        {[[0, "Never"], [1, "1 day"], [7, "7 days"], [30, "30 days"], [90, "90 days"], [365, "1 year"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
    <Switch checked={settings.memoryEnabled} onChange={(v) => updateSettings({ memoryEnabled: v })} label="Memory" description="Only facts you choose to “Remember” are stored." />
    <div className="rounded-2xl border hairline p-4">
      <div className="mb-2 flex items-center justify-between"><span className="font-medium">Memory ({memory.data?.length ?? 0})</span>
        {!!memory.data?.length && <button className="btn-danger py-1 text-xs" onClick={async () => { if (confirm("Delete all memory?")) { await api.del("/api/memory"); memory.reload(); } }}>Delete all</button>}</div>
      <ul className="max-h-60 space-y-1.5 overflow-auto">{memory.data?.map((m) => <li key={m.id} className="flex items-start gap-2 text-sm"><span className="flex-1 text-muted">{m.content}</span><button className="icon-btn h-7 w-7" aria-label="Forget" onClick={async () => { await api.del(`/api/memory/${m.id}`); memory.reload(); }}><Trash2 className="h-3.5 w-3.5" /></button></li>)}</ul>
      {!memory.data?.length && <p className="text-sm text-faint">Nothing remembered.</p>}
    </div>
    <div className="rounded-2xl border hairline p-4 space-y-3">
      <div className="font-medium">Session cleanup</div>
      <Switch checked={settings.cleanup.onSleep} onChange={(v) => updateSettings({ cleanup: { ...settings.cleanup, onSleep: v } })} label="Clean up on sleep, lock or lid close" description="Desktop app. Sentrix closes and does not reopen on wake." />
      <Switch checked={settings.cleanup.onShutdown} onChange={(v) => updateSettings({ cleanup: { ...settings.cleanup, onShutdown: v } })} label="Clean up on shutdown" />
      <Switch checked={settings.cleanup.clearSessionData} onChange={(v) => updateSettings({ cleanup: { ...settings.cleanup, clearSessionData: v } })} label="Sign out and clear session data during cleanup" description="Documents, notes and keys are kept." />
    </div>
    <div className="flex flex-wrap gap-2">
      <button className="btn-danger border border-danger/30" onClick={async () => { if (confirm("Delete all conversations?")) { await api.del("/api/conversations"); toast("History deleted", "success"); } }}>Delete all history</button>
    </div>
  </>);
}

function CaptureSettings() {
  const { settings, updateSettings } = useApp();
  const d = desktop();
  const set = (patch: Partial<typeof settings.overlay>) => { const o = { ...settings.overlay, ...patch }; updateSettings({ overlay: o }); d?.setOpacity(o.opacity); d?.setAlwaysOnTop(o.alwaysOnTop); d?.setCompact(o.compact); };
  return (<>
    <H sub="Capture happens only when you ask, with a visible indicator. Images are analysed and discarded.">Capture & overlay</H>
    <Switch checked={settings.capture.allowScreenCapture} onChange={(v) => updateSettings({ capture: { ...settings.capture, allowScreenCapture: v } })} label="Allow screen capture" description="Your browser or OS will also ask for permission." />
    <Switch disabled={!settings.capture.allowScreenCapture} checked={settings.capture.continuousAnalysis} onChange={(v) => updateSettings({ capture: { ...settings.capture, continuousAnalysis: v } })} label="Allow continuous analysis" description="Re-analyses while a capture session is active. Off by default; uses more API credits." />
    <div className="flex items-center gap-3"><label htmlFor="interval" className="text-sm">Interval</label><input id="interval" type="number" min={5} max={300} className="input w-24" value={settings.capture.continuousIntervalSec} onChange={(e) => updateSettings({ capture: { ...settings.capture, continuousIntervalSec: Math.min(300, Math.max(5, Number(e.target.value) || 20)) } })} /><span className="text-sm text-muted">seconds</span></div>
    <Segmented label="Default SideView" value={settings.sideViewMode} onChange={(v) => updateSettings({ sideViewMode: v })} options={[{ value: "compact", label: "Compact" }, { value: "standard", label: "Standard" }, { value: "detailed", label: "Detailed" }]} />
    <div className="rounded-2xl border hairline p-4 space-y-3">
      <div className="font-medium">Floating overlay {d ? "" : <span className="text-xs font-normal text-faint">(desktop app; also applies to the in-browser panel)</span>}</div>
      <label className="flex items-center gap-3 text-sm">Opacity<input type="range" min={0.4} max={1} step={0.02} value={settings.overlay.opacity} onChange={(e) => set({ opacity: Number(e.target.value) })} className="flex-1 accent-[rgb(var(--c-accent))]" />{Math.round(settings.overlay.opacity * 100)}%</label>
      <Switch checked={settings.overlay.alwaysOnTop} onChange={(v) => set({ alwaysOnTop: v })} label="Always on top" />
      <Switch checked={settings.overlay.compact} onChange={(v) => set({ compact: v })} label="Compact mode" />
    </div>
  </>);
}

function SiteList({ value, onChange, label }: { value: string[]; onChange: (v: string[]) => void; label: string }) {
  const [draft, setDraft] = useState("");
  const add = () => { const h = draft.trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0]; if (/^[a-z0-9.-]+$/.test(h) && !value.includes(h)) onChange([...value, h]); setDraft(""); };
  return (<div><div className="label">{label}</div>
    <div className="flex gap-2"><input aria-label={label} className="input" placeholder="example.com" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())} /><button className="btn-outline" onClick={add}>Add</button></div>
    <div className="mt-2 flex flex-wrap gap-1.5">{value.map((h) => <span key={h} className="chip">{h}<button aria-label={`Remove ${h}`} onClick={() => onChange(value.filter((x) => x !== h))}>×</button></span>)}</div></div>);
}

function Writing() {
  const { settings, updateSettings } = useApp();
  const w = settings.write, t = settings.translate;
  return (<>
    <H sub="Applies in Sentrix and, through the extension, on other sites.">Sentrix Write & Translate</H>
    <Switch checked={w.enabled} onChange={(v) => updateSettings({ write: { ...w, enabled: v } })} label="Writing suggestions" />
    <Switch checked={w.autoCorrect} onChange={(v) => updateSettings({ write: { ...w, autoCorrect: v } })} label="Auto-correct obvious typos" description="Only fixes marked safe; meaning-changing edits always ask." />
    <Segmented label="AI checks" value={w.aiChecks} onChange={(v) => updateSettings({ write: { ...w, aiChecks: v } })} options={[{ value: "on-request", label: "On request" }, { value: "while-typing", label: "While typing" }]} />
    <div><label className="label" htmlFor="wprof">Writing profile</label><select id="wprof" className="input w-auto" value={w.profile} onChange={(e) => updateSettings({ write: { ...w, profile: e.target.value as typeof w.profile } })}>{["natural", "simple", "advanced", "academic", "professional", "concise"].map((p) => <option key={p}>{p}</option>)}</select></div>
    <SiteList label="Write disabled on these sites" value={w.disabledSites} onChange={(v) => updateSettings({ write: { ...w, disabledSites: v } })} />
    <hr className="hairline" />
    <Switch checked={t.autoTranslate} onChange={(v) => updateSettings({ translate: { ...t, autoTranslate: v } })} label="Auto-translate foreign text in Lens" />
    <Switch checked={t.showOriginal} onChange={(v) => updateSettings({ translate: { ...t, showOriginal: v } })} label="Show original next to translations" />
    <SiteList label="Translate disabled on these sites" value={t.disabledSites} onChange={(v) => updateSettings({ translate: { ...t, disabledSites: v } })} />
  </>);
}

function Shortcuts() {
  const { settings, updateSettings, toast } = useApp();
  const [draft, setDraft] = useState(settings.shortcuts);
  const LABELS: Record<keyof typeof draft, string> = { toggleOverlay: "Show / hide overlay", capture: "Capture screen", translateSelection: "Translate selection", quickHide: "Quick hide (minimize)" };
  const save = async () => {
    await updateSettings({ shortcuts: draft });
    const r = await desktop()?.updateShortcuts(draft);
    toast(r?.failed.length ? `Couldn’t register: ${r.failed.join(", ")}` : "Shortcuts saved", r?.failed.length ? "error" : "success");
  };
  return (<>
    <H sub="Global shortcuts work in the desktop app. In the browser, Ctrl+K opens the command palette and Ctrl+Shift+J the floating assistant.">Shortcuts</H>
    {(Object.keys(LABELS) as (keyof typeof draft)[]).map((k) => (
      <div key={k} className="flex items-center gap-3"><label className="w-48 text-sm" htmlFor={`sc-${k}`}>{LABELS[k]}</label><input id={`sc-${k}`} className="input font-mono" value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} /></div>))}
    <p className="text-xs text-faint">Format: CommandOrControl+Shift+Letter. Quick hide only minimizes the window.</p>
    <button className="btn-primary" onClick={save}>Save shortcuts</button>
  </>);
}

function Skills() {
  const { settings, updateSettings } = useApp();
  const skills = useLoad(() => api.get<Omit<SkillDefinition, "triggers">[]>("/api/skills"));
  const enabled = new Set(settings.enabledSkills ?? skills.data?.map((s) => s.id) ?? []);
  return (<>
    <H sub="Skills add focused instructions when your message matches them.">Skills</H>
    <div className="grid gap-2 sm:grid-cols-2">{skills.data?.map((s) => (
      <div key={s.id} className="rounded-2xl border hairline p-3"><Switch checked={enabled.has(s.id)} onChange={(v) => { const n = new Set(enabled); v ? n.add(s.id) : n.delete(s.id); updateSettings({ enabledSkills: [...n] }); }} label={s.name} description={s.description} /></div>))}</div>
  </>);
}

function Extension() {
  const { toast } = useApp();
  const tokens = useLoad(() => api.get<{ id: string; label: string; created_at: string; last_used_at: string | null }[]>("/api/pairing"));
  const [label, setLabel] = useState("Chrome");
  const [fresh, setFresh] = useState<string | null>(null);
  return (<>
    <H sub="Pair the Sentrix extension so Write and Translate follow you on other sites. Sentrix never runs on Bluebook, lockdown browsers or proctored exams.">Browser extension</H>
    <ol className="list-decimal space-y-1 pl-5 text-sm text-muted"><li>Run <code>npm run build -w @sentrix/extension</code>, then load <code>apps/extension/dist</code> as an unpacked extension (chrome://extensions → Developer mode).</li><li>Create a pairing token below and paste it into the extension’s options.</li></ol>
    <div className="flex gap-2"><input aria-label="Token label" className="input" value={label} onChange={(e) => setLabel(e.target.value)} />
      <button className="btn-primary" onClick={async () => { const r = await api.post<{ token: string }>("/api/pairing", { label }); setFresh(r.token); tokens.reload(); }}>Create token</button></div>
    {fresh && <Notice tone="warn">Copy this token now — it won’t be shown again. <code className="break-all">{fresh}</code> <button className="btn-ghost py-0.5 text-xs" onClick={async () => { await copyText(fresh); toast("Copied", "success"); }}>Copy</button></Notice>}
    <ul className="space-y-2">{tokens.data?.map((t) => (
      <li key={t.id} className="flex items-center gap-3 rounded-2xl border hairline p-3 text-sm"><span className="flex-1">{t.label}</span><span className="text-xs text-faint">{t.last_used_at ? `used ${new Date(t.last_used_at).toLocaleDateString()}` : "never used"}</span>
        <button className="btn-danger py-1 text-xs" onClick={async () => { await api.del(`/api/pairing/${t.id}`); tokens.reload(); }}>Revoke</button></li>))}</ul>
  </>);
}

function Usage() {
  const u = useLoad(() => api.get<{ rows: { provider: string; model: string; feature: string; requests: number; input: number; output: number }[]; daily: { day: string; requests: number; tokens: number }[] }>("/api/usage"));
  const max = Math.max(1, ...(u.data?.daily.map((d) => d.tokens) ?? [1]));
  return (<>
    <H sub="Last 30 days. Counts only — content isn’t logged. Billing is by your provider.">Usage</H>
    <div className="flex h-36 items-end gap-1.5" role="img" aria-label="Tokens per day, last 14 days">
      {u.data?.daily.map((d) => <div key={d.day} className="group relative flex-1"><div className="rounded-t-lg bg-gradient-to-t from-[rgb(var(--c-accent))] to-[rgb(var(--c-ember))] transition group-hover:brightness-125" style={{ height: `${Math.max(4, (d.tokens / max) * 130)}px` }} /><span className="sr-only">{d.day}: {d.tokens} tokens</span></div>)}
      {!u.data?.daily.length && <p className="text-sm text-faint">No usage yet.</p>}
    </div>
    {!!u.data?.rows.length && <table className="w-full text-sm"><thead className="text-left text-xs uppercase tracking-wider text-faint"><tr><th className="py-2">Model</th><th>Feature</th><th className="text-right">Requests</th><th className="text-right">Tokens in / out</th></tr></thead>
      <tbody>{u.data.rows.map((r, i) => <tr key={i} className="border-t hairline"><td className="py-2">{r.model}</td><td>{r.feature}</td><td className="text-right tabular-nums">{r.requests}</td><td className="text-right tabular-nums">{(r.input ?? 0).toLocaleString()} / {(r.output ?? 0).toLocaleString()}</td></tr>)}</tbody></table>}
  </>);
}

function Monitoring() {
  const { settings, updateSettings } = useApp();
  const [url, setUrl] = useState(settings.monitoring.statusUrl);
  const [report, setReport] = useState<{ status: string; message: string; disclaimer: string; checkedAt: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const check = async () => { setError(null); try { setReport(await api.get("/api/monitoring")); } catch (e) { setError(errorMessage(e)); } };
  return (<>
    <H sub="Shows status only from an authorized source your school or employer provides. Sentrix never detects, hides from or disables monitoring software.">Monitoring status</H>
    <div><label className="label" htmlFor="mon-url">Status URL (HTTPS, optional)</label>
      <div className="flex gap-2"><input id="mon-url" className="input" placeholder="https://status.example.edu/monitoring" value={url} onChange={(e) => setUrl(e.target.value)} /><button className="btn-outline" onClick={() => updateSettings({ monitoring: { statusUrl: url.trim() } })}>Save</button><button className="btn-primary" onClick={check}>Check</button></div></div>
    <ErrorBanner message={error} />
    {report && <div className="rounded-2xl border hairline p-4"><div className="font-medium capitalize">{report.status.replace("-", " ")}</div><p className="text-sm text-muted">{report.message}</p></div>}
    <Notice tone="warn">Monitoring being enabled is different from someone actively watching. Sentrix can’t know whether a teacher is viewing your screen, and “not detected” never means you’re unmonitored.</Notice>
  </>);
}

const UPDATE_TEXT: Record<UpdateStatus["state"], string> = {
  disabled: "Automatic updates are off for this build.", idle: "Not checked yet.", checking: "Checking for updates…",
  available: "An update is available.", "not-available": "You’re on the latest version.", downloading: "Downloading the update…",
  downloaded: "The update is ready to install.", error: "Update check failed.",
};
function Updates() {
  const { settings, updateSettings } = useApp();
  const d = desktop();
  const status = useUpdateStatus();
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof settings.updates>) => { const u = { ...settings.updates, ...patch }; updateSettings({ updates: u }); d?.setUpdatePrefs(u).catch(() => undefined); };
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };
  if (!d) return (<>
    <H sub="The web app is always current when you reload. Updates apply to the Sentrix desktop app.">Updates</H>
    <Notice>Open Command Center → Updates inside the desktop app to check for, download and install new versions.</Notice>
  </>);
  const s = status;
  return (<>
    <H sub="Sentrix checks a signed release feed. It never restarts on its own: a downloaded update installs when you choose, or the next time you quit.">Updates</H>
    <div className="rounded-2xl border hairline p-4 space-y-3" aria-live="polite">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div><div className="text-sm text-muted">Installed version</div><div className="font-display text-2xl">{s?.currentVersion ?? "…"}</div></div>
        {s?.version && s.state !== "not-available" && <span className="badge-pct">New: {s.version}</span>}
      </div>
      <p className="text-sm">{s ? (s.state === "error" || s.state === "disabled" ? s.message ?? UPDATE_TEXT[s.state] : UPDATE_TEXT[s.state]) : "Loading…"}
        {s?.checkedAt && s.state === "not-available" && <span className="text-faint"> Last checked {new Date(s.checkedAt).toLocaleString()}.</span>}</p>
      {s?.state === "downloading" && (
        <div className="h-2 overflow-hidden rounded-full bg-[rgb(var(--c-raised))]" role="progressbar" aria-label="Download progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={s.progress ?? 0}>
          <div className="h-full rounded-full bg-[linear-gradient(90deg,#8b0000,#ff6363)] transition-[width] duration-300" style={{ width: `${s.progress ?? 0}%` }} />
        </div>)}
      {s?.releaseNotes && (s.state === "available" || s.state === "downloaded") && <details className="text-sm"><summary className="cursor-pointer text-muted">What’s new</summary><p className="mt-2 whitespace-pre-wrap">{s.releaseNotes}</p></details>}
      <div className="flex flex-wrap gap-2">
        <button className="btn-outline" disabled={busy || !s || ["disabled", "checking", "downloading", "downloaded"].includes(s.state)} onClick={() => run(() => d.checkForUpdates())}>Check for updates</button>
        {s?.state === "available" && <button className="btn-primary" disabled={busy} onClick={() => run(() => d.downloadUpdate())}>Download {s.version}</button>}
        {s?.state === "downloaded" && <button className="btn-primary" onClick={() => d.installUpdate()}>Restart &amp; update</button>}
      </div>
    </div>
    <Switch disabled={s?.state === "disabled"} checked={settings.updates.checkAutomatically} onChange={(v) => set({ checkAutomatically: v })} label="Check automatically" description="On startup and every 6 hours." />
    <Switch disabled={s?.state === "disabled"} checked={settings.updates.autoDownload} onChange={(v) => set({ autoDownload: v })} label="Download automatically" description="Download in the background; otherwise Sentrix asks first. Installing always waits for you or the next quit." />
  </>);
}
