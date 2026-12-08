import { Ban, BookOpen, GraduationCap, ShieldAlert } from "lucide-react";
import type { PlatformDefinition } from "@sentrix/shared";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { useApp } from "../lib/state";
import { Notice, PageHeader, Switch } from "../components/ui";

const POLICY = {
  learning: { label: "Learning", icon: BookOpen, cls: "text-ok", text: "Full explanations and answers." },
  "assessment-sensitive": { label: "Teach-first", icon: GraduationCap, cls: "text-warn", text: "Likely graded. Concept first; answer behind “Reveal answer”. Nothing is ever submitted for you." },
  excluded: { label: "Disabled", icon: Ban, cls: "text-danger", text: "Secure testing environment. Sentrix does not run here." },
} as const;

export default function Platforms() {
  const { settings, updateSettings } = useApp();
  const list = useLoad(() => api.get<PlatformDefinition[]>("/api/platforms"));
  const disabled = new Set(settings.disabledPlatforms);
  const toggle = (id: string, on: boolean) => updateSettings({ disabledPlatforms: on ? [...disabled].filter((x) => x !== id) : [...disabled, id] });
  return (
    <div className="pb-6">
      <PageHeader icon={<GraduationCap className="h-5 w-5" />} title="Platform hub" subtitle="How Sentrix behaves on the learning platforms it recognises." />
      <div className="mb-4"><Notice>Recognition uses the page address (extension) or visible text in a screenshot (Lens). Sentrix reads only what you share; it has no private API access to these platforms and never auto-answers or submits.</Notice></div>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {list.data?.map((p) => {
          const pol = POLICY[p.policy]; const Icon = pol.icon;
          return (
            <li key={p.id} className="card card-hover flex flex-col p-5">
              <div className="flex items-start gap-3">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border hairline bg-[var(--glass-strong)] font-display text-lg">{p.name[0]}</div>
                <div className="min-w-0 flex-1"><h2 className="font-display font-medium">{p.name}</h2><div className={`flex items-center gap-1 text-xs ${pol.cls}`}><Icon className="h-3.5 w-3.5" aria-hidden /> {pol.label}</div></div>
              </div>
              <p className="mt-3 flex-1 text-sm text-muted">{p.notes}</p>
              <p className="mt-2 text-xs text-faint">{pol.text}</p>
              <div className="mt-3 border-t hairline pt-3">
                {p.policy === "excluded"
                  ? <div className="flex items-center gap-2 text-xs text-muted"><ShieldAlert className="h-4 w-4 text-danger" aria-hidden /> Always off. This can’t be changed.</div>
                  : <Switch checked={!disabled.has(p.id)} onChange={(v) => toggle(p.id, v)} label="Enabled on this platform" description={p.integrations.join(" · ")} />}
              </div>
            </li>
          );
        })}
        {list.loading && [0, 1, 2].map((i) => <li key={i} className="skeleton h-48" />)}
      </ul>
    </div>
  );
}
