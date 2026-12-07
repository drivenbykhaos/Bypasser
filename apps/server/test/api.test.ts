import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createApp } from "../src/app";
import { loadConfig } from "../src/config";
import type { AIProvider, AIRequest, AIStreamEvent } from "../src/ai/types";

delete process.env.ANTHROPIC_API_KEY;
delete process.env.OPENAI_API_KEY;

class FakeProvider implements AIProvider {
  id = "anthropic" as const;
  label = "Fake";
  calls: AIRequest[] = [];
  constructor(public reply: (req: AIRequest) => string) {}
  isConfigured() { return true; }
  async *stream(req: AIRequest): AsyncGenerator<AIStreamEvent> {
    this.calls.push(req);
    const text = this.reply(req);
    for (const chunk of text.match(/.{1,20}/gs) ?? []) yield { type: "text", text: chunk };
    yield { type: "done", usage: { input: 10, output: 20 }, stopReason: "end_turn", citations: [], model: req.model };
  }
}

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sentrix-test-"));
  const { app, ctx } = createApp(loadConfig({ SENTRIX_DATA_DIR: dir } as NodeJS.ProcessEnv));
  const agent = request.agent(app);
  return { app, ctx, agent, dir };
}

async function login(agent: ReturnType<typeof request.agent>) {
  const res = await agent.post("/api/session").send({});
  expect(res.status).toBe(200);
  return res.body.csrfToken as string;
}

const sideView = {
  detectedText: "Which organelle makes ATP? A. Nucleus B. Mitochondria", contentSummary: "A biology multiple-choice question",
  questionType: "multiple-choice", question: "Which organelle makes ATP?", choices: [{ label: "A", text: "Nucleus" }, { label: "B", text: "Mitochondria" }],
  answer: "Mitochondria", answerChoiceLabel: "B", confidence: "high", shortExplanation: "Mitochondria run cellular respiration.",
  steps: [], concepts: ["cellular respiration"], example: null, brainstorm: [], translation: null, warnings: [],
};
const PNG = "data:image/png;base64,iVBORw0KGgo=";

describe("security", () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => { t = setup(); });

  it("serves health without auth but protects the API", async () => {
    expect((await t.agent.get("/api/health")).status).toBe(200);
    expect((await t.agent.get("/api/settings")).status).toBe(401);
  });

  it("sets hardened headers and an HttpOnly SameSite cookie", async () => {
    const res = await t.agent.post("/api/session").send({});
    expect(res.headers["content-security-policy"]).toContain("default-src 'self'");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    const cookie = String(res.headers["set-cookie"]);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
  });

  it("requires the CSRF token for writes", async () => {
    const csrf = await login(t.agent);
    expect((await t.agent.patch("/api/settings").send({ accent: "#ff0055" })).status).toBe(403);
    expect((await t.agent.patch("/api/settings").set("x-sentrix-csrf", "wrong").send({ accent: "#ff0055" })).status).toBe(403);
    const ok = await t.agent.patch("/api/settings").set("x-sentrix-csrf", csrf).send({ accent: "#ff0055" });
    expect(ok.status).toBe(200);
    expect(ok.body.accent).toBe("#ff0055");
  });

  it("blocks cross-origin writes even with a token", async () => {
    const csrf = await login(t.agent);
    const res = await t.agent.patch("/api/settings").set("x-sentrix-csrf", csrf).set("origin", "https://evil.example").send({ accent: "#000000" });
    expect(res.status).toBe(403);
  });

  it("validates settings input", async () => {
    const csrf = await login(t.agent);
    expect((await t.agent.patch("/api/settings").set("x-sentrix-csrf", csrf).send({ accent: "red;}" })).status).toBe(400);
    expect((await t.agent.patch("/api/settings").set("x-sentrix-csrf", csrf).send({ monitoring: { statusUrl: "http://insecure" } })).status).toBe(400);
  });

  it("stores API keys encrypted and never returns them", async () => {
    const csrf = await login(t.agent);
    const secret = "sk-ant-test-1234567890abcdef";
    const put = await t.agent.put("/api/keys/anthropic").set("x-sentrix-csrf", csrf).send({ value: secret });
    expect(put.body).toMatchObject({ configured: true, hint: "••••cdef" });
    const providers = await t.agent.get("/api/providers");
    expect(JSON.stringify(providers.body)).not.toContain(secret);
    const row = t.ctx.db.prepare("SELECT ciphertext FROM secrets").get() as { ciphertext: string };
    expect(row.ciphertext).not.toContain(secret);
    expect(t.ctx.keys.get("anthropic")).toBe(secret);
  });

  it("requires a passcode when configured", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sentrix-pass-"));
    const { app } = createApp(loadConfig({ SENTRIX_DATA_DIR: dir, SENTRIX_PASSCODE: "correct horse battery" } as NodeJS.ProcessEnv));
    expect((await request(app).post("/api/session").send({ passcode: "nope" })).status).toBe(401);
    expect((await request(app).post("/api/session").send({ passcode: "correct horse battery" })).status).toBe(200);
  });

  it("refuses insecure network deployments", () => {
    expect(() => loadConfig({ SENTRIX_HOST: "0.0.0.0", SENTRIX_PASSCODE: "a-long-passcode-123" } as NodeJS.ProcessEnv)).toThrow(/HTTPS/);
    expect(() => loadConfig({ SENTRIX_HOST: "0.0.0.0" } as NodeJS.ProcessEnv)).toThrow(/PASSCODE/);
  });

  it("accepts pairing tokens for the extension and revokes them", async () => {
    const csrf = await login(t.agent);
    const { body } = await t.agent.post("/api/pairing").set("x-sentrix-csrf", csrf).send({ label: "Chrome" });
    expect(body.token).toMatch(/^stx_/);
    const ext = await request(t.app).post("/api/write/local").set("authorization", `Bearer ${body.token}`).send({ text: "teh cat" });
    expect(ext.status).toBe(200);
    await t.agent.delete(`/api/pairing/${body.id}`).set("x-sentrix-csrf", csrf);
    expect((await request(t.app).post("/api/write/local").set("authorization", `Bearer ${body.token}`).send({ text: "x" })).status).toBe(401);
  });
});

describe("features", () => {
  let t: ReturnType<typeof setup>;
  let csrf: string;
  beforeEach(async () => { t = setup(); csrf = await login(t.agent); });
  const post = (url: string, body: unknown) => t.agent.post(url).set("x-sentrix-csrf", csrf).send(body as object);

  it("explains that no provider is configured", async () => {
    const res = await post("/api/translate", { text: "hola", target: "en" });
    expect(res.status).toBe(503);
    expect(res.body.error.message).toMatch(/Command Center/);
  });

  it("runs local writing checks without AI", async () => {
    const res = await post("/api/write/local", { text: "i went to the the store" });
    expect(res.body.suggestions.map((s: { kind: string }) => s.kind)).toEqual(["capitalization", "repetition"]);
  });

  it("streams chat over SSE and saves history without images", async () => {
    const fake = new FakeProvider(() => "Photosynthesis turns light into chemical energy.");
    t.ctx.ai.providers.anthropic = fake;
    const res = await post("/api/chat", { messages: [{ role: "user", content: "What is photosynthesis?" }], images: [PNG] });
    expect(res.headers["content-type"]).toMatch(/text\/event-stream/);
    expect(res.text).toContain("event: delta");
    expect(res.text).toContain("event: done");
    expect(fake.calls[0].messages[0].images).toEqual([PNG]);
    const convs = await t.agent.get("/api/conversations");
    const conv = await t.agent.get(`/api/conversations/${convs.body[0].id}`);
    expect(conv.body.messages).toHaveLength(2);
    expect(conv.body.messages[0].content).not.toContain("base64");
    expect((await t.agent.get("/api/conversations?q=photo")).body).toHaveLength(1);
  });

  it("returns SideView results and flags assessments as teach-first", async () => {
    t.ctx.ai.providers.anthropic = new FakeProvider(() => JSON.stringify({ ...sideView, detectedText: `Unit Test: ${sideView.detectedText}` }));
    const res = await post("/api/vision/analyze", { image: PNG, pageUrl: "https://www.ixl.com/science", sideViewMode: "compact" });
    expect(res.status).toBe(200);
    expect(res.body.result.answerChoiceLabel).toBe("B");
    expect(res.body.platform.id).toBe("ixl");
    expect(res.body.teachFirst).toBe(true);
  });

  it("repairs malformed model JSON once", async () => {
    let n = 0;
    t.ctx.ai.providers.anthropic = new FakeProvider(() => (n++ === 0 ? "Sure! {not json" : JSON.stringify(sideView)));
    const res = await post("/api/vision/analyze", { image: PNG });
    expect(res.status).toBe(200);
    expect(n).toBe(2);
  });

  it("refuses to run in secure testing environments", async () => {
    const fake = new FakeProvider(() => JSON.stringify(sideView));
    t.ctx.ai.providers.anthropic = fake;
    const byUrl = await post("/api/vision/analyze", { image: PNG, pageUrl: "https://bluebook.collegeboard.org/test" });
    expect(byUrl.status).toBe(403);
    expect(fake.calls).toHaveLength(0);
    t.ctx.ai.providers.anthropic = new FakeProvider(() => JSON.stringify({ ...sideView, detectedText: "Bluebook — Section 1, Module 1" }));
    expect((await post("/api/vision/analyze", { image: PNG })).status).toBe(403);
  });

  it("rejects non-image uploads", async () => {
    expect((await post("/api/vision/analyze", { image: "data:text/html;base64,PHNjcmlwdD4=" })).status).toBe(400);
  });

  it("drops invented video timestamps", async () => {
    t.ctx.ai.providers.anthropic = new FakeProvider(() => JSON.stringify({
      topic: "Cells", shortSummary: "s", detailedSummary: "d", notes: [], vocabulary: [], keyConcepts: ["mitosis"], flashcards: [],
      keyMoments: [{ seconds: 5, title: "real", detail: "" }, { seconds: 9999, title: "fake", detail: "" }],
      quiz: [{ question: "q", choices: ["a", "b"], answerIndex: 1, explanation: "" }, { question: "bad", choices: ["a"], answerIndex: 3, explanation: "" }],
    }));
    const vtt = "WEBVTT\n\n00:00:05.000 --> 00:00:09.000\nMitosis is cell division.\n\n00:00:10.000 --> 00:00:20.000\nIt has four phases.";
    const res = await post("/api/video/analyze", { transcript: vtt });
    expect(res.body.hasTiming).toBe(true);
    expect(res.body.analysis.keyMoments.map((k: { seconds: number | null }) => k.seconds)).toEqual([5, null]);
    expect(res.body.analysis.quiz).toHaveLength(1);
  });

  it("anchors AI writing suggestions to real text", async () => {
    t.ctx.ai.providers.anthropic = new FakeProvider(() => JSON.stringify({ tone: "casual", readability: "easy", suggestions: [
      { kind: "grammar", original: "they was", replacement: "they were", explanation: "Agreement", start: 0 },
      { kind: "spelling", original: "not in text", replacement: "x", explanation: "", start: 0 },
    ] }));
    const res = await post("/api/write/check", { text: "Yesterday they was late." });
    expect(res.body.suggestions).toHaveLength(1);
    expect(res.body.suggestions[0]).toMatchObject({ start: 10, end: 18 });
  });

  it("manages notes, decks, assignments and progress", async () => {
    await post("/api/notes", { title: "Bio", body: "Mitochondria 100% powerhouse" });
    expect((await t.agent.get("/api/notes?q=100%")).body).toHaveLength(1);
    expect((await t.agent.get("/api/notes?q=_")).body).toHaveLength(0);
    const deck = await post("/api/decks", { title: "Cells", cards: [{ front: "ATP?", back: "Energy" }] });
    const cards = await t.agent.get(`/api/decks/${deck.body.id}/cards?due=1`);
    const rev = await post(`/api/cards/${cards.body[0].id}/review`, { knew: true });
    expect(rev.body.box).toBe(1);
    expect((await post("/api/assignments", { title: "Essay", dueAt: "2026-12-10T12:00:00.000Z" })).status).toBe(200);
    await post("/api/progress/record", { results: [{ topic: "Mitosis", correct: false }, { topic: "Mitosis", correct: true }] });
    const prog = await t.agent.get("/api/progress");
    expect(prog.body.weak[0].name).toBe("Mitosis");
  });

  it("tracks usage per feature", async () => {
    t.ctx.ai.providers.anthropic = new FakeProvider(() => JSON.stringify({ detectedSource: "es", translation: "hello", uncertain: [], phraseNotes: [] }));
    await post("/api/translate", { text: "hola", target: "en" });
    const usage = await t.agent.get("/api/usage");
    expect(usage.body.rows[0]).toMatchObject({ feature: "translate", requests: 1 });
  });

  it("cleans up session data but keeps saved work", async () => {
    await post("/api/notes", { title: "Keep me", body: "x" });
    const res = await post("/api/session/cleanup", {});
    expect(res.body.ok).toBe(true);
    expect((await t.agent.get("/api/settings")).status).toBe(401);
    const csrf2 = await login(t.agent);
    expect(csrf2).toBeTruthy();
    expect((await t.agent.get("/api/notes")).body).toHaveLength(1);
  });
});
