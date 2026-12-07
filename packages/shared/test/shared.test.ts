import { describe, expect, it } from "vitest";
import {
  applySuggestions, checkTextLocally, detectPlatformFromText, detectPlatformFromUrl, matchSkills, parseTranscript,
  registerSkill, searchLanguages, textStats, wordDiff, cuesToPrompt, describeMonitoring,
} from "../src";

describe("writeRules", () => {
  it("finds misspellings, repeats, capitalization and spacing", () => {
    const text = "i recieve the the letter  today . it was wierd";
    const s = checkTextLocally(text);
    const kinds = s.map((x) => x.kind);
    expect(kinds).toContain("spelling");
    expect(kinds).toContain("repetition");
    expect(kinds).toContain("capitalization");
    const fixed = applySuggestions(text, s.filter((x) => x.autoFixable));
    expect(fixed).toBe("I receive the letter today. It was weird");
  });
  it("keeps case when correcting", () => {
    const [s] = checkTextLocally("Teh cat");
    expect(s.replacement).toBe("The");
  });
  it("does not flag correct text", () => {
    expect(checkTextLocally("This is a clean sentence. It has no problems.")).toEqual([]);
  });
  it("computes stats", () => {
    expect(textStats("One two three. Four five!")).toMatchObject({ words: 5, sentences: 2 });
  });
});

describe("platforms", () => {
  it("detects by URL including subdomains", () => {
    expect(detectPlatformFromUrl("https://www.khanacademy.org/math").id).toBe("khan");
    expect(detectPlatformFromUrl("https://r12.core.learn.edgenuity.com/x").id).toBe("edgenuity");
    expect(detectPlatformFromUrl("not a url").id).toBe("generic");
    expect(detectPlatformFromUrl("https://evilkahoot.it.example.com").id).toBe("generic");
  });
  it("marks secure testing environments as excluded", () => {
    expect(detectPlatformFromUrl("https://bluebook.collegeboard.org/").policy).toBe("excluded");
    expect(detectPlatformFromText("Welcome to Bluebook. Question 3 of 27").policy).toBe("excluded");
  });
});

describe("skills", () => {
  it("matches triggers and supports registration", () => {
    expect(matchSkills("solve 2x + 3 = 7").map((s) => s.id)).toContain("math");
    registerSkill({ id: "chem", name: "Chem", description: "", capability: "reasoning", triggers: [/stoichiometry/i], prompt: "" });
    expect(matchSkills("help with stoichiometry").map((s) => s.id)).toContain("chem");
    expect(() => registerSkill({ id: "math", name: "x", description: "", capability: "general", triggers: [], prompt: "" })).toThrow();
  });
});

describe("transcripts", () => {
  it("parses VTT with timing and dedupes rolling captions", () => {
    const vtt = "WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nHello <b>class</b>\n\n00:00:03.000 --> 00:00:04.000\nHello class\n\n01:02.500 --> 01:04.000\nCells divide";
    const cues = parseTranscript(vtt);
    expect(cues).toHaveLength(2);
    expect(cues[1].start).toBeCloseTo(62.5);
    expect(cuesToPrompt(cues)).toContain("[1:02] Cells divide");
  });
  it("parses SRT", () => {
    const srt = "1\n00:00:05,000 --> 00:00:07,000\nMitosis\n\n2\n00:00:08,000 --> 00:00:09,000\nhas phases";
    expect(parseTranscript(srt).map((c) => c.start)).toEqual([5, 8]);
  });
  it("reports no timing for plain text", () => {
    expect(parseTranscript("Para one.\n\nPara two.")[0].start).toBeNull();
  });
});

describe("misc", () => {
  it("diffs words", () => {
    const d = wordDiff("the quick fox", "the slow fox");
    expect(d.filter((p) => p.type !== "same").map((p) => p.text.trim())).toEqual(["quick", "slow"]);
  });
  it("searches languages", () => {
    expect(searchLanguages("espa")[0].code).toBe("es");
  });
  it("never says unmonitored", () => {
    expect(describeMonitoring("not-detected", "School status API")).toMatch(/does not mean/);
  });
});

import { computeStreak } from "../src/analytics";
describe("computeStreak", () => {
  it("counts the current run ending today or yesterday, and the best run", () => {
    expect(computeStreak([], "2026-03-10")).toEqual({ current: 0, best: 0 });
    expect(computeStreak(["2026-03-08", "2026-03-09", "2026-03-10"], "2026-03-10")).toEqual({ current: 3, best: 3 });
    expect(computeStreak(["2026-03-08", "2026-03-09"], "2026-03-10")).toEqual({ current: 2, best: 2 });
    expect(computeStreak(["2026-02-01", "2026-02-02", "2026-02-03", "2026-02-04", "2026-03-07"], "2026-03-10")).toEqual({ current: 0, best: 4 });
    expect(computeStreak(["2026-02-28", "2026-03-01"], "2026-03-01")).toEqual({ current: 2, best: 2 }); // month boundary
  });
});
