/**
 * Content script: a selection toolbar (Translate / Check / Improve / Rewrite), a checker for text fields,
 * page translation (shown beside the page, never replacing it) and an opt-in auto-translate offer.
 * - Never runs on secure testing sites (manifest exclude_matches + runtime check) or sites you disabled.
 * - Never reads password, payment or one-time-code fields, and never submits anything.
 * - All server text is rendered with textContent (no HTML injection). UI lives in a closed shadow root.
 */
import { applyAt, hostOf, isExcludedUrl, isSensitiveField, isSiteDisabled, langLabel, shouldOfferTranslation, TOOLBAR_REWRITES, TOOLBAR_TONES, type ExtConfig } from "./lib";

declare const __SX_SHADOW_MODE__: "open" | "closed";
type Api = { ok: boolean; status: number; data?: any; error?: string };
const api = (method: "GET" | "POST", path: string, body?: unknown) => chrome.runtime.sendMessage({ type: "api", method, path, body }) as Promise<Api>;

interface Suggestion { kind: string; start: number; end: number; original: string; replacement: string; explanation: string }
type Editable = HTMLTextAreaElement | HTMLInputElement | HTMLElement;

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; font-family: Inter, system-ui, -apple-system, "Segoe UI", sans-serif; }
.bar, .panel, .dot, .widget, .widget-min { position: fixed; z-index: 2147483647; }
.bar { display: flex; gap: 4px; padding: 5px; border-radius: 999px; background: rgba(12,12,13,.92); border: 1px solid rgba(255,255,255,.14);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.12), 0 10px 30px -8px rgba(139,0,0,.8); backdrop-filter: blur(16px); animation: in .16s ease-out both; }
.bar button, .btn { all: unset; cursor: pointer; padding: 6px 11px; border-radius: 999px; font-size: 12.5px; color: #f2f3f5; transition: background .15s, transform .15s; }
.bar button:hover, .btn:hover { background: rgba(255,255,255,.1); }
.bar button:focus-visible, .btn:focus-visible, .x:focus-visible, .dot:focus-visible { outline: 2px solid #ff6363; outline-offset: 2px; }
.bar .brand { width: 22px; height: 22px; padding: 0; border-radius: 999px; background: radial-gradient(circle at 35% 30%, #d01418, #8b0000 60%, #2a0000); align-self: center; margin-left: 2px; }
.panel { width: 360px; max-height: 420px; display: flex; flex-direction: column; border-radius: 20px; color: #f2f3f5; font-size: 13.5px; line-height: 1.5;
  background: radial-gradient(70% 50% at 0% 0%, rgba(139,0,0,.35), transparent 70%), rgba(12,12,13,.96); border: 1px solid rgba(255,255,255,.14);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.12), 0 24px 60px -16px rgba(0,0,0,.9), 0 0 40px -12px rgba(139,0,0,.7); animation: in .18s ease-out both; }
.widget { width: 320px; display: flex; flex-direction: column; border-radius: 16px; color: #f2f3f5; font-size: 13.5px;
  background: radial-gradient(70% 50% at 0% 0%, rgba(139,0,0,.35), transparent 70%), rgba(12,12,13,.96); border: 1px solid rgba(255,255,255,.14);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.12), 0 24px 60px -16px rgba(0,0,0,.9), 0 0 40px -12px rgba(139,0,0,.7); animation: in .2s ease-out both; }
.widget-head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid rgba(255,255,255,.08); cursor: move; user-select: none; }
.widget-head .brand { width: 18px; height: 18px; padding: 0; border-radius: 999px; background: radial-gradient(circle at 35% 30%, #d01418, #8b0000 60%, #2a0000); }
.widget-head .title { flex: 1; font-weight: 600; font-size: 13px; }
.widget-min { width: 48px; height: 48px; border-radius: 999px; cursor: pointer; border: 1px solid rgba(255,255,255,.25);
  background: radial-gradient(circle at 35% 30%, #d01418, #8b0000 60%, #2a0000); box-shadow: 0 0 20px rgba(200,20,20,.8); animation: in .2s ease-out both; display: flex; align-items: center; justify-content: center; }
.widget-min:hover { box-shadow: 0 0 24px rgba(208,20,24,.95); transform: scale(1.05); }
.widget-buttons { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px; }
.widget-btn { all: unset; cursor: pointer; flex: 1; min-width: 140px; padding: 8px 12px; border-radius: 8px; border: 1px solid rgba(255,255,255,.12);
  background: rgba(255,255,255,.05); color: #f2f3f5; font-size: 12px; font-weight: 500; text-align: center; transition: all .15s; }
.widget-btn:hover { background: rgba(255,255,255,.12); border-color: rgba(255,255,255,.2); }
.widget-btn.primary { background: linear-gradient(135deg, #a30d10, #8b0000); border-color: rgba(255,255,255,.14); }
.widget-btn.primary:hover { filter: brightness(1.15); }
.head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid rgba(255,255,255,.08); font-weight: 600; }
.head .t { flex: 1; } .x { all: unset; cursor: pointer; width: 24px; height: 24px; text-align: center; border-radius: 999px; color: #a8aeb6; }
.x:hover { background: rgba(255,255,255,.1); color: #fff; }
.body { overflow: auto; padding: 12px; } .muted { color: #a8aeb6; font-size: 12px; } .err { color: #ff8a8a; }
.item { padding: 9px 10px; border-radius: 12px; border: 1px solid rgba(255,255,255,.08); margin-bottom: 8px; background: rgba(255,255,255,.03); }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; } .chip[aria-pressed="true"] { background: rgba(208,20,24,.35); }
select.btn { padding: 5px 8px; border: 1px solid rgba(113,119,128,.5); background: #141416; }
.offer { position: fixed; z-index: 2147483647; right: 16px; top: 16px; display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 12px; border-radius: 999px; color: #f2f3f5; font-size: 12.5px;
  background: rgba(12,12,13,.94); border: 1px solid rgba(255,255,255,.14); box-shadow: 0 10px 30px -8px rgba(139,0,0,.8); animation: in .2s ease-out both; }
.del { color: #ff8a8a; text-decoration: line-through; } .add { color: #86efac; }
.row { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; }
.primary { background: linear-gradient(135deg, #a30d10, #8b0000); border: 1px solid rgba(255,255,255,.14); }
.primary:hover { filter: brightness(1.15); background: linear-gradient(135deg, #a30d10, #8b0000); }
.ghost { border: 1px solid rgba(113,119,128,.5); }
.dot { width: 26px; height: 26px; border-radius: 999px; cursor: pointer; border: 1px solid rgba(255,255,255,.25);
  background: radial-gradient(circle at 35% 30%, #d01418, #8b0000 60%, #2a0000); box-shadow: 0 0 14px rgba(200,20,20,.7); animation: in .2s ease-out both; }
.badge { display:inline-block; min-width: 16px; padding: 0 4px; border-radius: 999px; background: #d9dce0; color: #080808; font-size: 10px; font-weight: 700; text-align: center; }
.loader { height: 3px; border-radius: 3px; background: linear-gradient(90deg, transparent, #d01418, transparent); background-size: 200% 100%; animation: sh 1.1s linear infinite; }
@keyframes sh { from { background-position: 200% 0 } to { background-position: -200% 0 } }
@keyframes in { from { opacity: 0; transform: translateY(4px) scale(.98) } to { opacity: 1; transform: none } }
@media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
`;

let cfg: ExtConfig | null = null;
let host: HTMLDivElement, root: ShadowRoot;
let bar: HTMLDivElement | null = null, panel: HTMLDivElement | null = null, dot: HTMLButtonElement | null = null, offer: HTMLDivElement | null = null;
let widget: HTMLDivElement | null = null, widgetMin: HTMLButtonElement | null = null;
let showOriginal = true, translateStyle: "natural" | "formal" | "casual" | "academic" = "natural";
let activeField: Editable | null = null;
let widgetMinimized = false, widgetX = 0, widgetY = 0, autoAnswerEnabled = false;
const WIDGET_STORAGE_KEY = "sentrix.widget";
const AUTO_ANSWER_KEY = "sentrix.autoAnswer";
const SECURE_SITES = ["bluebook.com", "proctorio.com", "honorlock.com", "proctoru.com", "examity.com", "proctor.io"];
const getWidgetPos = () => {
  try { const p = JSON.parse(sessionStorage.getItem(WIDGET_STORAGE_KEY) || "{}"); return { x: p.x ?? 16, y: p.y ?? 16, minimized: p.minimized ?? false }; } catch { return { x: 16, y: 16, minimized: false }; }
};
const saveWidgetPos = () => {
  try { sessionStorage.setItem(WIDGET_STORAGE_KEY, JSON.stringify({ x: widgetX, y: widgetY, minimized: widgetMinimized })); } catch { /* storage blocked */ }
};
const isSecureSite = () => SECURE_SITES.some(s => location.hostname.includes(s));
const getAutoAnswerState = () => {
  try { return localStorage.getItem(AUTO_ANSWER_KEY) === "true"; } catch { return false; }
};
const setAutoAnswerState = (val: boolean) => {
  try { localStorage.setItem(AUTO_ANSWER_KEY, val ? "true" : "false"); } catch { /* storage blocked */ }
};

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...kids: (Node | string)[]) => {
  const e = document.createElement(tag);
  const { cls, ...rest } = props as any;
  if (cls) e.className = cls;
  Object.assign(e, rest);
  for (const k of kids) e.append(k);
  return e;
};

function mount() {
  host = document.createElement("div");
  host.setAttribute("data-sentrix", "");
  root = host.attachShadow({ mode: __SX_SHADOW_MODE__ }); // "closed" in release builds
  root.append(el("style", { textContent: CSS }));
  document.documentElement.append(host);
}

// ---------- Selection context ----------
interface SelCtx { text: string; rect: DOMRect; field: HTMLTextAreaElement | HTMLInputElement | null; range: Range | null; editable: boolean }
function currentSelection(): SelCtx | null {
  const a = document.activeElement;
  if (a instanceof HTMLTextAreaElement || (a instanceof HTMLInputElement && a.type === "text")) {
    if (isSensitiveField(a) || a.selectionStart == null || a.selectionEnd == null || a.selectionStart === a.selectionEnd) return null;
    return { text: a.value.slice(a.selectionStart, a.selectionEnd), rect: a.getBoundingClientRect(), field: a, range: null, editable: !a.readOnly && !a.disabled };
  }
  const s = window.getSelection();
  if (!s || s.isCollapsed || !s.rangeCount) return null;
  const range = s.getRangeAt(0);
  const node = range.commonAncestorContainer instanceof Element ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
  if (node?.closest("[data-sentrix]")) return null;
  const rect = range.getBoundingClientRect();
  return { text: s.toString(), rect, field: null, range: range.cloneRange(), editable: !!node?.closest("[contenteditable=''],[contenteditable='true'],[contenteditable='plaintext-only']") };
}

function replaceSelection(ctx: SelCtx, text: string): boolean {
  if (ctx.field) {
    const f = ctx.field;
    const start = f.value.indexOf(ctx.text);
    if (start === -1) return false;
    f.focus();
    f.setRangeText(text, start, start + ctx.text.length, "end");
    f.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
  if (ctx.range && ctx.editable) {
    const s = window.getSelection();
    s?.removeAllRanges(); s?.addRange(ctx.range);
    // insertText keeps the editor's undo stack and works in most rich editors (Gmail, Outlook, Notion…).
    return document.execCommand("insertText", false, text);
  }
  return false;
}

// ---------- UI ----------
function hideBar() { bar?.remove(); bar = null; }
function closePanel() { panel?.remove(); panel = null; }

// ---------- Floating Widget ----------
function createWidget() {
  const w = el("div", { cls: "widget", role: "region", ariaLabel: "Sentrix floating toolbar" } as any);
  const head = el("div", { cls: "widget-head", role: "button", tabIndex: 0, ariaLabel: "Drag to move Sentrix widget" } as any);
  head.append(el("span", { cls: "brand" }), el("span", { cls: "title", textContent: "Sentrix" }),
    el("button", { cls: "x", textContent: "−", ariaLabel: "Minimize", onclick: toggleMinimize, style: "width:24px;height:24px;padding:0" } as any));

  const btns = el("div", { cls: "widget-buttons" });
  if (cfg!.translateEnabled) btns.append(el("button", { cls: "widget-btn", textContent: "Translate", onclick: () => handleWidgetAction("translate") } as any));
  if (cfg!.writeEnabled) {
    btns.append(el("button", { cls: "widget-btn", textContent: "Check", onclick: () => handleWidgetAction("check") } as any));
    btns.append(el("button", { cls: "widget-btn", textContent: "Improve", onclick: () => handleWidgetAction("improve") } as any));
  }

  // Auto-answer toggle (only on non-secure sites)
  if (!isSecureSite()) {
    const toggle = el("label", { style: "display:flex;align-items:center;gap:6px;padding:8px 10px;font-size:12px;border-top:1px solid rgba(255,255,255,.08);cursor:pointer" } as any,
      el("input", { type: "checkbox", checked: autoAnswerEnabled, onchange: (e: Event) => { autoAnswerEnabled = (e.target as HTMLInputElement).checked; setAutoAnswerState(autoAnswerEnabled); if (autoAnswerEnabled) scanPageForAnswers(); } } as any),
      el("span", { textContent: "Auto-answer Q" }));
    w.append(toggle);
  }

  w.append(head, btns);

  // Make draggable
  let dragging = false, startX = 0, startY = 0, startLeft = 0, startTop = 0;
  head.addEventListener("mousedown", (e) => {
    if ((e.target as Element).closest(".x")) return; // don't drag on the minimize button
    dragging = true;
    startX = e.clientX;
    startY = e.clientY;
    startLeft = w.offsetLeft;
    startTop = w.offsetTop;
    e.preventDefault();
  });

  document.addEventListener("mousemove", (e) => {
    if (!dragging || widgetMinimized) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    widgetX = Math.max(0, Math.min(window.innerWidth - w.offsetWidth, startLeft + dx));
    widgetY = Math.max(0, Math.min(window.innerHeight - w.offsetHeight, startTop + dy));
    w.style.left = `${widgetX}px`;
    w.style.top = `${widgetY}px`;
    saveWidgetPos();
  });

  document.addEventListener("mouseup", () => { dragging = false; });

  return w;
}

function createWidgetMin() {
  const btn = el("button", { cls: "widget-min", ariaLabel: "Expand Sentrix widget", title: "Sentrix" } as any);
  btn.addEventListener("click", toggleMinimize);
  return btn;
}

function toggleMinimize() {
  widgetMinimized = !widgetMinimized;
  if (widgetMinimized) {
    widget?.remove();
    widgetMin = createWidgetMin();
    widgetMin!.style.left = `${widgetX}px`;
    widgetMin!.style.top = `${widgetY}px`;
    root.append(widgetMin);
  } else {
    widgetMin?.remove();
    widget = createWidget();
    widget!.style.left = `${widgetX}px`;
    widget!.style.top = `${widgetY}px`;
    root.append(widget);
  }
  saveWidgetPos();
}

function handleWidgetAction(action: string) {
  const sel = currentSelection();
  if (!sel || sel.text.trim().length < 2) return;
  if (action === "translate") runTranslate(sel);
  else if (action === "check") runCheck(sel.text, sel.rect, sel.editable ? { ctx: sel } : null);
  else if (action === "improve") runImprove(sel);
}

// ---------- Auto-answer for study questions ----------
function scanPageForAnswers() {
  if (isSecureSite() || !autoAnswerEnabled) return;
  // Find all multiple choice radio buttons and select dropdowns
  const radios = document.querySelectorAll('input[type="radio"]');
  const selects = document.querySelectorAll('select');
  if (radios.length === 0 && selects.length === 0) return;

  // Handle radio buttons
  radios.forEach((radio: HTMLInputElement) => {
    const label = document.querySelector(`label[for="${radio.id}"]`) || radio.closest("label");
    if (!label) return;
    // Mark with a data attribute so we don't re-process
    if (radio.dataset.sentrixChecked) return;
    radio.dataset.sentrixChecked = "true";

    // Find the question (usually a parent with text)
    let questionEl = radio.closest("[role='group'], .question, .quiz-question, .options");
    if (!questionEl) questionEl = radio.parentElement?.parentElement;
    if (!questionEl) return;

    const questionText = questionEl.innerText?.split("\n")[0] || "";
    if (questionText.length < 5) return; // Not a real question

    // Get all options for this question
    const options = Array.from(questionEl.querySelectorAll('input[type="radio"]'))
      .map((r: HTMLInputElement) => {
        const lbl = document.querySelector(`label[for="${r.id}"]`) || r.closest("label");
        return lbl?.innerText || r.value || "";
      })
      .filter(o => o.length > 0);

    if (options.length < 2) return;

    // Send to API to get the correct answer
    api("POST", "/api/write/answer", { question: questionText, options }).then((r) => {
      if (!r.ok || !r.data?.answer) return;
      const correctAnswer = r.data.answer;
      // Find and highlight the matching radio
      Array.from(questionEl!.querySelectorAll('input[type="radio"]')).forEach((rad: HTMLInputElement) => {
        const lbl = document.querySelector(`label[for="${rad.id}"]`) || rad.closest("label");
        if (lbl?.innerText?.includes(correctAnswer)) {
          lbl.style.backgroundColor = "rgba(74, 222, 128, 0.2)";
          lbl.style.borderRadius = "4px";
          lbl.style.padding = "4px 8px";
          lbl.innerHTML = `✓ ${lbl.innerHTML}`;
        }
      });
    }).catch(() => {}); // Silently fail if API unavailable
  });

  // Handle select dropdowns
  selects.forEach((select: HTMLSelectElement) => {
    if (select.dataset.sentrixChecked) return;
    select.dataset.sentrixChecked = "true";

    // Find the question text (usually before the select)
    let questionEl = select.closest("[role='group'], .question, .quiz-question");
    if (!questionEl) questionEl = select.parentElement?.parentElement;
    if (!questionEl) return;

    const questionText = questionEl.innerText?.split("\n")[0] || "";
    if (questionText.length < 5) return;

    // Get all options from the select
    const options = Array.from(select.options)
      .map((opt: HTMLOptionElement) => opt.text || opt.value)
      .filter(o => o.length > 0 && o !== "Select..." && o !== "Choose..." && !o.toLowerCase().includes("select"));

    if (options.length < 2) return;

    // Send to API to get the correct answer
    api("POST", "/api/write/answer", { question: questionText, options }).then((r) => {
      if (!r.ok || !r.data?.answer) return;
      const correctAnswer = r.data.answer;
      // Highlight the correct option
      Array.from(select.options).forEach((opt: HTMLOptionElement) => {
        if (opt.text?.includes(correctAnswer) || opt.value?.includes(correctAnswer)) {
          opt.style.backgroundColor = "rgba(74, 222, 128, 0.2)";
          opt.style.fontWeight = "bold";
          opt.text = `✓ ${opt.text}`;
        }
      });
      // Visual indicator on select itself
      select.style.borderColor = "#4ade80";
      select.style.backgroundColor = "rgba(74, 222, 128, 0.1)";
    }).catch(() => {}); // Silently fail if API unavailable
  });
}

function place(node: HTMLElement, rect: DOMRect, w: number, h: number) {
  const x = Math.min(Math.max(8, rect.left), window.innerWidth - w - 8);
  const below = rect.bottom + 8 + h < window.innerHeight;
  node.style.left = `${x}px`;
  node.style.top = `${below ? rect.bottom + 8 : Math.max(8, rect.top - h - 8)}px`;
}

function showBar(ctx: SelCtx) {
  hideBar();
  const b = el("div", { cls: "bar", role: "toolbar", ariaLabel: "Sentrix" } as any);
  b.append(el("span", { cls: "brand", title: "Sentrix", ariaHidden: "true" } as any));
  if (cfg!.translateEnabled) b.append(el("button", { textContent: "Translate", onclick: () => runTranslate(ctx) }));
  if (cfg!.writeEnabled) {
    b.append(el("button", { textContent: "Check", onclick: () => runCheck(ctx.text, ctx.rect, ctx.editable ? { ctx } : null) }));
    b.append(el("button", { textContent: "Improve", onclick: () => runImprove(ctx) }));
    b.append(el("button", { textContent: "Rewrite…", onclick: () => runRewrite(ctx, "rewrite") }));
  }
  b.addEventListener("mousedown", (e) => e.preventDefault()); // keep the page selection
  root.append(b);
  place(b, ctx.rect, 340, 40);
  bar = b;
}

function openPanel(title: string, rect: DOMRect) {
  hideBar(); closePanel();
  const body = el("div", { cls: "body" }, el("div", { cls: "loader", role: "progressbar", ariaLabel: "Working" } as any));
  const p = el("div", { cls: "panel", role: "dialog", ariaLabel: `Sentrix ${title}` } as any,
    el("div", { cls: "head" }, el("span", { cls: "brand" }), el("span", { cls: "t", textContent: `Sentrix · ${title}` }), el("button", { cls: "x", textContent: "×", ariaLabel: "Close", onclick: closePanel } as any)),
    body);
  p.addEventListener("keydown", (e) => { if (e.key === "Escape") closePanel(); });
  root.append(p);
  place(p, rect, 360, 300);
  panel = p;
  return body;
}
const fail = (body: HTMLElement, msg?: string) => { body.replaceChildren(el("p", { cls: "err", textContent: msg ?? "Something went wrong." })); };
const copyBtn = (text: string) => el("button", { cls: "btn ghost", textContent: "Copy", onclick: async (e: MouseEvent) => { await navigator.clipboard.writeText(text); (e.target as HTMLElement).textContent = "Copied"; } } as any);

async function runTranslate(ctx: SelCtx) {
  const body = openPanel("Translate", ctx.rect);
  const r = await api("POST", "/api/translate", { text: ctx.text.slice(0, 30_000), source: "auto", target: cfg!.targetLanguage, style: "natural", explainPhrases: false });
  if (!r.ok) return fail(body, r.error);
  const d = r.data as { detectedSource: string; translation: string; uncertain: { phrase: string; note: string }[] };
  body.replaceChildren(
    el("div", { cls: "muted", textContent: `${d.detectedSource} → ${cfg!.targetLanguage}` }),
    el("p", { textContent: d.translation, style: "margin:6px 0 0;white-space:pre-wrap" } as any),
    ...(d.uncertain.length ? [el("div", { cls: "item", style: "margin-top:10px" } as any, el("div", { cls: "muted", textContent: "May be uncertain" }), ...d.uncertain.map((u) => el("div", {}, el("b", { textContent: u.phrase }), ` — ${u.note}`)))] : []),
    el("div", { cls: "row" }, copyBtn(d.translation), ...(ctx.editable ? [el("button", { cls: "btn primary", textContent: "Replace selection", onclick: () => { if (!replaceSelection(ctx, d.translation)) fail(body, "Couldn’t replace here — use Copy instead."); else closePanel(); } })] : [])),
  );
}

const runImprove = (ctx: SelCtx) => runRewrite(ctx, "clarity");

/** Rewrite the selection with one action; the panel lets you switch action (and tone) and re-run. */
async function runRewrite(ctx: SelCtx, action: string, tone: string = "neutral") {
  const label = action === "clarity" ? "Improve clarity" : TOOLBAR_REWRITES.find((r) => r.action === action)?.label ?? "Rewrite";
  const body = openPanel(label, ctx.rect);
  const chips = el("div", { cls: "chips", role: "group", ariaLabel: "Rewrite action" } as any,
    ...TOOLBAR_REWRITES.map((r) => el("button", { cls: "btn ghost chip", textContent: r.label, ariaPressed: String(r.action === action), onclick: () => runRewrite(ctx, r.action, tone) } as any)));
  if (action === "change-tone") {
    const sel = el("select", { cls: "btn", ariaLabel: "Tone" } as any, ...TOOLBAR_TONES.map((t) => el("option", { value: t, textContent: t[0].toUpperCase() + t.slice(1), selected: t === tone })));
    sel.onchange = () => runRewrite(ctx, "change-tone", sel.value);
    chips.append(sel);
  }
  body.prepend(chips);
  const r = await api("POST", "/api/write/rewrite", { text: ctx.text.slice(0, 30_000), action, ...(action === "change-tone" ? { tone } : {}) });
  if (!panel || !body.isConnected) return;
  if (!r.ok) { fail(body, r.error); body.prepend(chips); return; }
  const d = r.data as { text: string; changes?: string[]; meaningChanged?: boolean; meaningNote?: string };
  body.replaceChildren(chips,
    el("p", { textContent: d.text, style: "margin:0;white-space:pre-wrap" } as any),
    ...(d.meaningChanged ? [el("p", { cls: "err", textContent: `Check this: ${d.meaningNote ?? "the meaning may have changed."}` })] : []),
    ...(d.changes?.length ? [el("ul", { style: "margin:8px 0 0;padding-left:18px;color:#a8aeb6;font-size:12px" } as any, ...d.changes.map((c) => el("li", { textContent: c })))] : []),
    el("div", { cls: "row" }, copyBtn(d.text), ...(ctx.editable ? [el("button", { cls: "btn primary", textContent: "Replace selection", onclick: () => { if (!replaceSelection(ctx, d.text)) fail(body, "Couldn’t replace here — use Copy instead."); else closePanel(); } })] : [])),
  );
}

/**
 * Translates the page's main readable text and shows it in a side panel. The page itself is left unchanged.
 * Only visible text is sent (innerText), capped at 12,000 characters.
 */
async function translatePage() {
  offer?.remove(); offer = null;
  const src = (document.querySelector("main, article, [role=main]") as HTMLElement | null) ?? document.body;
  const text = src.innerText.replace(/\n{3,}/g, "\n\n").trim().slice(0, 12_000);
  const rect = new DOMRect(window.innerWidth - 376, 8, 0, 0);
  const body = openPanel("Translate page", rect);
  if (!text) return fail(body, "There’s no readable text on this page.");
  const r = await api("POST", "/api/translate", { text, source: "auto", target: cfg!.targetLanguage, style: translateStyle, explainPhrases: false });
  if (!r.ok) return fail(body, r.error);
  const d = r.data as { detectedSource: string; translation: string; uncertain: { phrase: string; note: string }[] };
  const orig = el("div", { cls: "item", hidden: !showOriginal, style: "white-space:pre-wrap;color:#a8aeb6" } as any, text);
  const toggle = el("button", { cls: "btn ghost", textContent: showOriginal ? "Hide original" : "Show original", onclick: () => { orig.hidden = !orig.hidden; toggle.textContent = orig.hidden ? "Show original" : "Hide original"; } } as any);
  body.replaceChildren(
    el("div", { cls: "muted", textContent: `${langLabel(d.detectedSource)} → ${langLabel(cfg!.targetLanguage)}${text.length >= 12_000 ? " · first part of the page" : ""}` }),
    el("div", { cls: "row", style: "margin:6px 0 10px" } as any, copyBtn(d.translation), toggle),
    el("p", { textContent: d.translation, style: "margin:0 0 10px;white-space:pre-wrap" } as any),
    ...(d.uncertain.length ? [el("div", { cls: "item" }, el("div", { cls: "muted", textContent: "May be uncertain" }), ...d.uncertain.map((u) => el("div", {}, el("b", { textContent: u.phrase }), ` — ${u.note}`)))] : []),
    orig,
  );
  panel!.style.maxHeight = "min(80vh, 640px)";
}

/** Auto-translate (opt-in in Sentrix settings): offer, never translate without a click. */
function maybeOfferTranslation() {
  const pageLang = document.documentElement.lang || "";
  if (!shouldOfferTranslation(pageLang, cfg!.targetLanguage) || sessionStorage.getItem("sentrix.offer.dismissed")) return;
  const dismiss = () => { offer?.remove(); offer = null; try { sessionStorage.setItem("sentrix.offer.dismissed", "1"); } catch { /* storage blocked */ } };
  offer = el("div", { cls: "offer", role: "region", ariaLabel: "Sentrix translation offer" } as any,
    el("span", { cls: "brand", style: "width:16px;height:16px;border-radius:999px;background:radial-gradient(circle at 35% 30%,#d01418,#8b0000 60%,#2a0000)" } as any),
    el("span", { textContent: `This page is in ${langLabel(pageLang)}.` }),
    el("button", { cls: "btn primary", textContent: `Translate to ${langLabel(cfg!.targetLanguage)}`, onclick: translatePage }),
    el("button", { cls: "x", textContent: "×", ariaLabel: "Not now", onclick: dismiss } as any));
  root.append(offer);
}

/** Checks text with offline rules first, then AI. `target` enables Apply for editable selections/fields. */
async function runCheck(text: string, rect: DOMRect, target: { ctx?: SelCtx; field?: Editable } | null) {
  const body = openPanel("Check writing", rect);
  const [local, ai] = await Promise.all([api("POST", "/api/write/local", { text }), api("POST", "/api/write/check", { text: text.slice(0, 20_000), profile: "natural" })]);
  if (!local.ok && !ai.ok) return fail(body, ai.error ?? local.error);
  const seen = new Set<string>();
  const list: Suggestion[] = [...(local.data?.suggestions ?? []), ...(ai.data?.suggestions ?? [])].filter((s: Suggestion) => {
    const k = `${s.start}:${s.original}`; if (seen.has(k)) return false; seen.add(k); return true;
  });
  const items = list.map((s) => {
    const row = el("div", { cls: "item" },
      el("div", {}, el("span", { cls: "del", textContent: s.original }), " → ", el("span", { cls: "add", textContent: s.replacement || "(remove)" })),
      el("div", { cls: "muted", textContent: `${s.kind} · ${s.explanation}` }));
    if (target) {
      const btns = el("div", { cls: "row" },
        el("button", { cls: "btn primary", textContent: "Apply", onclick: () => { if (applySuggestion(target, s)) row.remove(); else row.append(el("div", { cls: "err", textContent: "That text changed — re-run the check." })); } }),
        el("button", { cls: "btn ghost", textContent: "Ignore", onclick: () => row.remove() }));
      row.append(btns);
    }
    return row;
  });
  body.replaceChildren(
    el("div", { cls: "muted", style: "margin-bottom:8px" } as any, list.length ? `${list.length} suggestion${list.length === 1 ? "" : "s"}` : "No issues found.", ai.ok ? (ai.data?.tone ? ` · Tone: ${ai.data.tone}` : "") : " · AI check unavailable, showing offline checks"),
    ...items,
  );
}

function applySuggestion(target: { ctx?: SelCtx; field?: Editable }, s: Suggestion): boolean {
  const f = target.field ?? target.ctx?.field;
  if (f instanceof HTMLTextAreaElement || f instanceof HTMLInputElement) {
    const next = applyAt(f.value, s);
    if (next == null) return false;
    // Use the native setter so frameworks (React etc.) see the change.
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(f), "value")?.set;
    setter ? setter.call(f, next) : (f.value = next);
    f.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
  const rootEl = (target.field as HTMLElement | undefined) ?? (target.ctx?.range?.commonAncestorContainer as Node | undefined);
  const range = rootEl ? findTextRange(rootEl instanceof Element ? rootEl : rootEl.parentElement!, s.original) : null;
  if (!range) return false;
  const sel = window.getSelection(); sel?.removeAllRanges(); sel?.addRange(range);
  return document.execCommand("insertText", false, s.replacement);
}

function findTextRange(rootEl: Element, needle: string): Range | null {
  const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const i = n.textContent?.indexOf(needle) ?? -1;
    if (i !== -1) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + needle.length); return r; }
  }
  return null;
}

// ---------- Field checker dot ----------
function editableTarget(t: EventTarget | null): Editable | null {
  if (t instanceof HTMLTextAreaElement) return isSensitiveField(t) || t.readOnly ? null : t;
  if (t instanceof HTMLInputElement) return t.type === "text" && !isSensitiveField(t) && !t.readOnly ? t : null;
  if (t instanceof HTMLElement && t.isContentEditable) return t.closest("[contenteditable]") as HTMLElement;
  return null;
}
const fieldText = (f: Editable) => (f instanceof HTMLTextAreaElement || f instanceof HTMLInputElement ? f.value : f.innerText);

function updateDot() {
  if (!cfg?.writeEnabled || !activeField || fieldText(activeField).trim().length < 20) { dot?.remove(); dot = null; return; }
  const r = activeField.getBoundingClientRect();
  if (r.width < 120 || r.height < 24) { dot?.remove(); dot = null; return; }
  if (!dot) {
    dot = el("button", { cls: "dot", ariaLabel: "Check writing with Sentrix", title: "Check writing with Sentrix" } as any);
    dot.addEventListener("mousedown", (e) => e.preventDefault());
    dot.addEventListener("click", () => { const f = activeField; if (f) runCheck(fieldText(f).slice(0, 20_000), f.getBoundingClientRect(), { field: f }); });
    root.append(dot);
  }
  dot.style.left = `${Math.min(window.innerWidth - 34, r.right - 32)}px`;
  dot.style.top = `${Math.min(window.innerHeight - 34, r.bottom - 32)}px`;
}

// ---------- Boot ----------
async function boot() {
  let autoOffer = false;
  if (window.top !== window && location.href === "about:blank") return;
  if (isExcludedUrl(location.href)) return; // secure testing site: do nothing at all
  const status = await chrome.runtime.sendMessage({ type: "site-status", url: location.href }).catch(() => null) as { excluded: boolean; disabled: boolean; paired: boolean } | null;
  if (!status || status.excluded || status.disabled) return;
  cfg = await chrome.runtime.sendMessage({ type: "config" }) as ExtConfig;
  // Respect per-site lists saved in Sentrix too.
  if (status.paired) {
    const s = await api("GET", "/api/settings");
    if (s.ok) {
      const h = hostOf(location.href);
      if (isSiteDisabled(h, s.data.write?.disabledSites ?? []) || !s.data.write?.enabled) cfg.writeEnabled = false;
      if (isSiteDisabled(h, s.data.translate?.disabledSites ?? [])) cfg.translateEnabled = false;
      if (!cfg.targetLanguage) cfg.targetLanguage = s.data.translate?.targetLanguage ?? "";
      showOriginal = s.data.translate?.showOriginal ?? true;
      translateStyle = s.data.translate?.style ?? "natural";
      autoOffer = !!s.data.translate?.autoTranslate && cfg.translateEnabled;
    }
  }
  cfg.targetLanguage ||= "en";
  if (!cfg.writeEnabled && !cfg.translateEnabled) return;
  mount();

  // Initialize auto-answer state
  autoAnswerEnabled = getAutoAnswerState();

  // Initialize floating widget
  const { x, y, minimized } = getWidgetPos();
  widgetX = x; widgetY = y; widgetMinimized = minimized;
  if (minimized) {
    widgetMin = createWidgetMin();
    widgetMin!.style.left = `${widgetX}px`;
    widgetMin!.style.top = `${widgetY}px`;
    root.append(widgetMin);
  } else {
    widget = createWidget();
    widget!.style.left = `${widgetX}px`;
    widget!.style.top = `${widgetY}px`;
    root.append(widget);
  }

  // Scan for answers if auto-answer is enabled
  if (autoAnswerEnabled && !isSecureSite()) {
    setTimeout(scanPageForAnswers, 500);
  }

  if (autoOffer) maybeOfferTranslation();

  document.addEventListener("mouseup", (e) => {
    if ((e.target as Element | null)?.closest?.("[data-sentrix]")) return;
    setTimeout(() => { const ctx = currentSelection(); if (ctx && ctx.text.trim().length >= 2 && ctx.text.length <= 5000) showBar(ctx); else hideBar(); }, 0);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { hideBar(); closePanel(); }
    if (e.ctrlKey && e.shiftKey && e.key === "X") { e.preventDefault(); toggleMinimize(); }
  });
  document.addEventListener("focusin", (e) => { activeField = editableTarget(e.target); updateDot(); });
  document.addEventListener("input", () => updateDot(), true);
  window.addEventListener("scroll", () => { hideBar(); updateDot(); }, true);
  window.addEventListener("resize", updateDot);
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type !== "context-action") return;
    if (msg.action === "translate-page") { if (cfg!.translateEnabled) translatePage(); return; }
    const sel = currentSelection();
    if (!sel && !msg.text) return; // keyboard shortcut with nothing selected
    const ctx = sel ?? { text: String(msg.text), rect: new DOMRect(window.innerWidth / 2 - 180, 80, 0, 0), field: null, range: null, editable: false };
    if (msg.action === "translate") runTranslate(ctx);
    else if (msg.action === "check") runCheck(ctx.text, ctx.rect, ctx.editable ? { ctx } : null);
    else if (msg.action === "improve") runImprove(ctx);
  });
}
boot();
