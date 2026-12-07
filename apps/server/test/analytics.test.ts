import { describe, expect, it } from "vitest";
import request from "supertest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createApp } from "../src/app";
import { loadConfig } from "../src/config";
import type { AnalyticsReport } from "@sentrix/shared";

delete process.env.ANTHROPIC_API_KEY;
delete process.env.OPENAI_API_KEY;

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sentrix-analytics-"));
  const { app, ctx } = createApp(loadConfig({ SENTRIX_DATA_DIR: dir } as NodeJS.ProcessEnv));
  return { ctx, agent: request.agent(app) };
}
const ago = (days: number, hours = 0) => new Date(Date.now() - days * 86_400_000 - hours * 3_600_000).toISOString();

describe("GET /api/analytics", () => {
  it("requires a session", async () => {
    const { agent } = setup();
    expect((await agent.get("/api/analytics")).status).toBe(401);
  });

  it("rejects ranges and timezones outside the allowed set", async () => {
    const { agent } = setup();
    await agent.post("/api/session").send({});
    expect((await agent.get("/api/analytics?range=12")).status).toBe(400);
    expect((await agent.get("/api/analytics?tz=9999")).status).toBe(400);
    expect((await agent.get("/api/analytics?tz=1%20minutes')")).status).toBe(400);
  });

  it("aggregates local activity for the range and the previous period", async () => {
    const { ctx, agent } = setup();
    await agent.post("/api/session").send({});
    const db = ctx.db;
    db.prepare("INSERT INTO conversations (id, title, mode, created_at, updated_at) VALUES ('c', 't', 'study', ?, ?)").run(ago(0), ago(0));
    const msg = db.prepare("INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, 'c', ?, 'x', ?)");
    msg.run("m1", "user", ago(0)); msg.run("m2", "assistant", ago(0)); msg.run("m3", "user", ago(2)); msg.run("m4", "user", ago(40));
    const focus = db.prepare("INSERT INTO focus_sessions (id, minutes, completed, created_at) VALUES (?, ?, ?, ?)");
    focus.run("f1", 25, 1, ago(0)); focus.run("f2", 50, 1, ago(1)); focus.run("f3", 25, 0, ago(1)); focus.run("f4", 30, 1, ago(10));
    const use = db.prepare("INSERT INTO usage (provider, model, feature, input_tokens, output_tokens, created_at) VALUES ('anthropic', 'm', ?, 100, 50, ?)");
    use.run("chat", ago(0)); use.run("chat", ago(1)); use.run("quiz", ago(3)); use.run("chat", ago(8));
    db.prepare("INSERT INTO topics (id, name, attempts, correct) VALUES ('t1', 'Cells', 10, 4), ('t2', 'Atoms', 5, 5), ('t3', 'Unseen', 0, 0)").run();
    db.prepare("INSERT INTO decks (id, title, created_at) VALUES ('d', 'Bio', ?)").run(ago(5));
    const card = db.prepare("INSERT INTO cards (id, deck_id, front, back, box, due_at) VALUES (?, 'd', 'f', 'b', ?, ?)");
    card.run("k1", 0, ago(1)); card.run("k2", 5, ago(-30)); card.run("k3", 5, ago(-30));
    const asg = db.prepare("INSERT INTO assignments (id, title, status, due_at, created_at) VALUES (?, 'a', ?, ?, ?)");
    asg.run("a1", "done", ago(2), ago(5)); asg.run("a2", "todo", ago(1), ago(5)); asg.run("a3", "in-progress", ago(-3), ago(5));

    const res = await agent.get("/api/analytics?range=7&tz=0");
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    const r = res.body as AnalyticsReport;
    expect(r.daily).toHaveLength(7);
    expect(r.totals).toMatchObject({ focusMinutes: 75, focusSessions: 2, messages: 2, aiRequests: 3, tokens: 450 });
    expect(r.totals.previous).toMatchObject({ focusMinutes: 30, aiRequests: 1, messages: 0 });
    expect(r.daily.at(-1)).toMatchObject({ focusMinutes: 25, messages: 1, aiRequests: 1 });
    expect(r.daily.reduce((s, d) => s + d.focusMinutes, 0)).toBe(75);
    expect(r.heatmap.flat().reduce((a, b) => a + b, 0)).toBe(2 + 3 + 2); // user messages + AI requests + completed focus
    expect(r.streak.current).toBeGreaterThanOrEqual(2);
    expect(r.topics.map((t) => t.name)).toEqual(["Cells", "Atoms"]);
    expect(r.quiz).toEqual({ attempts: 15, correct: 9 });
    expect(r.cards).toEqual({ boxes: [1, 0, 0, 0, 0, 2], due: 1 });
    expect(r.assignments).toEqual({ todo: 1, inProgress: 1, done: 1, overdue: 1 });
    expect(r.features).toEqual([{ feature: "chat", requests: 2, inputTokens: 200, outputTokens: 100 }, { feature: "quiz", requests: 1, inputTokens: 100, outputTokens: 50 }]);
  });

  it("buckets days in the user's timezone", async () => {
    const { ctx, agent } = setup();
    await agent.post("/api/session").send({});
    // Midnight UTC today (always in the past) is 23:00 *yesterday* at UTC−1.
    const t = new Date(); t.setUTCHours(0, 0, 0, 0);
    ctx.db.prepare("INSERT INTO focus_sessions (id, minutes, completed, created_at) VALUES ('f', 20, 1, ?)").run(t.toISOString());
    const utc = (await agent.get("/api/analytics?range=7&tz=0")).body as AnalyticsReport;
    const west = (await agent.get("/api/analytics?range=7&tz=-60")).body as AnalyticsReport;
    expect(utc.daily.at(-1)!.focusMinutes).toBe(20);
    expect(west.daily.at(-2)!.focusMinutes).toBe(20);
    expect(west.daily.at(-1)!.focusMinutes).toBe(0);
  });
});
