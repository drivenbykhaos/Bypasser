/** API client: session bootstrap, CSRF header, typed errors and SSE streaming. */
export class ApiError extends Error {
  constructor(public status: number, message: string, public code = "error", public issues?: { path: string; message: string }[]) { super(message); }
}
export class PasscodeRequiredError extends Error {}

let csrf: string | null = null;
let sessionPromise: Promise<void> | null = null;
let passcode: string | null = null;

export function setPasscode(p: string) { passcode = p; sessionPromise = null; }

async function startSession(): Promise<void> {
  const state = await fetch("/api/session", { credentials: "same-origin" }).then((r) => r.json()).catch(() => null);
  if (state?.active && state.csrfToken) { csrf = state.csrfToken; return; }
  if (state?.passcodeRequired && !passcode) throw new PasscodeRequiredError("Passcode required");
  const res = await fetch("/api/session", {
    method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
    body: JSON.stringify(passcode ? { passcode } : {}),
  });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401 && body?.error?.code === "bad_passcode") { passcode = null; throw new PasscodeRequiredError(body.error.message); }
  if (!res.ok) throw new ApiError(res.status, body?.error?.message ?? "Could not start a session. Is the Sentrix server running?", body?.error?.code);
  csrf = body.csrfToken;
}

export function ensureSession() {
  if (!sessionPromise) sessionPromise = startSession().catch((e) => { sessionPromise = null; throw e; });
  return sessionPromise;
}

async function raw(method: string, url: string, body?: unknown, signal?: AbortSignal, retry = true): Promise<Response> {
  await ensureSession();
  let res: Response;
  try {
    res = await fetch(url, {
      method, credentials: "same-origin", signal,
      headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(method !== "GET" && csrf ? { "x-sentrix-csrf": csrf } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(0, "Can't reach the Sentrix server. Make sure it is running.", "offline");
  }
  if ((res.status === 401 || res.status === 403) && retry) {
    const err = await res.clone().json().catch(() => null);
    if (["unauthenticated", "csrf"].includes(err?.error?.code)) { sessionPromise = null; csrf = null; return raw(method, url, body, signal, false); }
  }
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new ApiError(res.status, err?.error?.message ?? `Request failed (${res.status})`, err?.error?.code, err?.error?.issues);
  }
  return res;
}

export const api = {
  get: <T>(url: string, signal?: AbortSignal) => raw("GET", url, undefined, signal).then((r) => r.json() as Promise<T>),
  post: <T>(url: string, body: unknown = {}, signal?: AbortSignal) => raw("POST", url, body, signal).then((r) => r.json() as Promise<T>),
  put: <T>(url: string, body: unknown) => raw("PUT", url, body).then((r) => r.json() as Promise<T>),
  patch: <T>(url: string, body: unknown) => raw("PATCH", url, body).then((r) => r.json() as Promise<T>),
  del: <T = { ok: boolean }>(url: string) => raw("DELETE", url).then((r) => r.json() as Promise<T>),
};

export interface SseHandlers { [event: string]: (data: any) => void }

/** POST a JSON body and dispatch Server-Sent Events to handlers. Resolves when the stream ends. */
export async function streamSse(url: string, body: unknown, handlers: SseHandlers, signal?: AbortSignal): Promise<void> {
  const res = await raw("POST", url, body, signal);
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf("\n\n")) >= 0) {
      const chunk = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const event = /^event: (.+)$/m.exec(chunk)?.[1] ?? "message";
      const data = /^data: (.+)$/m.exec(chunk)?.[1];
      if (data) {
        const parsed = JSON.parse(data);
        if (event === "error") throw new ApiError(500, parsed.message ?? "Stream failed", "stream_error");
        handlers[event]?.(parsed);
      }
    }
  }
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");
