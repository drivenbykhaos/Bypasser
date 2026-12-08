/**
 * Sentrix Write — instant, offline checks that run on every keystroke without sending text anywhere.
 * Deeper grammar/clarity analysis is done by the AI endpoint, only when the user asks or opts in.
 */
export interface LocalSuggestion {
  kind: "spelling" | "grammar" | "punctuation" | "capitalization" | "repetition" | "style";
  start: number;
  end: number;
  original: string;
  replacement: string;
  explanation: string;
  /** Safe enough to apply automatically when auto-correct is on. */
  autoFixable: boolean;
}

/** Frequent misspellings → corrections. Kept short and unambiguous on purpose. */
export const COMMON_MISSPELLINGS: Record<string, string> = {
  teh: "the", recieve: "receive", recieved: "received", seperate: "separate", definately: "definitely", occured: "occurred",
  untill: "until", wich: "which", becuase: "because", beleive: "believe", acheive: "achieve", goverment: "government",
  enviroment: "environment", tommorow: "tomorrow", tomorow: "tomorrow", alot: "a lot", wierd: "weird", thier: "their",
  arguement: "argument", calender: "calendar", concious: "conscious", embarass: "embarrass", existance: "existence",
  foriegn: "foreign", independant: "independent", liason: "liaison", millenium: "millennium", neccessary: "necessary",
  noticable: "noticeable", occassion: "occasion", persue: "pursue", posession: "possession", publically: "publicly",
  realy: "really", relevent: "relevant", reccomend: "recommend", refered: "referred", succesful: "successful",
  suprise: "surprise", truely: "truly", wether: "whether", writting: "writing", begining: "beginning", accomodate: "accommodate",
  adress: "address", basicly: "basically", buisness: "business", comming: "coming", completly: "completely", dissapoint: "disappoint",
  finaly: "finally", freind: "friend", grammer: "grammar", happend: "happened", immediatly: "immediately", knowlege: "knowledge",
  libary: "library", occurence: "occurrence", peice: "piece", probaly: "probably", remeber: "remember", sentance: "sentence",
  similiar: "similar", stregth: "strength", thru: "through", usualy: "usually", youre: "you're", dont: "don't", doesnt: "doesn't",
  cant: "can't", wont: "won't", didnt: "didn't", isnt: "isn't", wasnt: "wasn't", im: "I'm", ive: "I've", shouldnt: "shouldn't",
};

const preserveCase = (orig: string, fix: string) =>
  orig[0] === orig[0].toUpperCase() && orig[0] !== orig[0].toLowerCase() ? fix[0].toUpperCase() + fix.slice(1) : fix;

export function checkTextLocally(text: string): LocalSuggestion[] {
  const out: LocalSuggestion[] = [];
  const push = (s: LocalSuggestion) => out.push(s);

  // Misspellings and lowercase "i".
  for (const m of text.matchAll(/\b[A-Za-z']+\b/g)) {
    const word = m[0];
    const start = m.index!;
    const lower = word.toLowerCase();
    if (word === "i") {
      push({ kind: "capitalization", start, end: start + 1, original: "i", replacement: "I", explanation: "The pronoun “I” is always capitalized.", autoFixable: true });
      continue;
    }
    const fix = COMMON_MISSPELLINGS[lower];
    if (fix) {
      push({ kind: "spelling", start, end: start + word.length, original: word, replacement: preserveCase(word, fix), explanation: `“${word}” is a common misspelling of “${fix}”.`, autoFixable: !fix.includes("'") && lower !== "thru" });
    }
  }

  // Repeated words: "the the".
  for (const m of text.matchAll(/\b(\w+)(\s+)\1\b/gi)) {
    const start = m.index!;
    push({ kind: "repetition", start, end: start + m[0].length, original: m[0], replacement: m[1], explanation: `“${m[1]}” is repeated.`, autoFixable: true });
  }

  // Multiple spaces between words.
  for (const m of text.matchAll(/(?<=\S) {2,}(?=\S)/g)) {
    push({ kind: "style", start: m.index!, end: m.index! + m[0].length, original: m[0], replacement: " ", explanation: "Extra space between words.", autoFixable: true });
  }

  // Space before punctuation.
  for (const m of text.matchAll(/(\w) +([,.;:!?])(?=\s|$)/g)) {
    const start = m.index! + 1;
    push({ kind: "punctuation", start, end: start + m[0].length - 1, original: m[0].slice(1), replacement: m[2], explanation: "No space goes before this punctuation mark.", autoFixable: true });
  }

  // Sentence should start with a capital letter.
  for (const m of text.matchAll(/(^|[.!?]\s+)([a-z])/g)) {
    const start = m.index! + m[1].length;
    // Skip common abbreviations like "e.g. x" / "i.e. x".
    const before = text.slice(Math.max(0, start - 6), start);
    if (/\b(e\.g|i\.e|etc|vs)\.\s+$/i.test(before)) continue;
    push({ kind: "capitalization", start, end: start + 1, original: m[2], replacement: m[2].toUpperCase(), explanation: "Sentences start with a capital letter.", autoFixable: true });
  }

  // "a" before a vowel sound (simple heuristic, not auto-fixed: "a university" is correct).
  for (const m of text.matchAll(/\b([Aa]) ([aeiAEI]\w*)/g)) {
    push({ kind: "grammar", start: m.index!, end: m.index! + 1, original: m[1], replacement: m[1] === "A" ? "An" : "an", explanation: "Use “an” before a word that starts with a vowel sound.", autoFixable: false });
  }

  return dedupe(out).sort((a, b) => a.start - b.start);
}

function dedupe(list: LocalSuggestion[]): LocalSuggestion[] {
  const result: LocalSuggestion[] = [];
  for (const s of list.sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (!result.some((r) => s.start < r.end && r.start < s.end)) result.push(s);
  }
  return result;
}

/** Apply suggestions (non-overlapping) right to left so offsets stay valid. */
export function applySuggestions(text: string, suggestions: Pick<LocalSuggestion, "start" | "end" | "replacement">[]): string {
  let out = text;
  for (const s of [...suggestions].sort((a, b) => b.start - a.start)) {
    out = out.slice(0, s.start) + s.replacement + out.slice(s.end);
  }
  return out;
}

export interface TextStats { words: number; characters: number; sentences: number; paragraphs: number; readingMinutes: number; avgSentenceLength: number }

export function textStats(text: string): TextStats {
  const words = (text.match(/\b[\p{L}\p{N}'’-]+\b/gu) ?? []).length;
  const sentences = (text.match(/[^.!?]+[.!?]+/g) ?? (text.trim() ? [text] : [])).length;
  const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim()).length;
  return { words, characters: text.length, sentences, paragraphs, readingMinutes: Math.max(words ? 1 : 0, Math.round(words / 230)), avgSentenceLength: sentences ? Math.round(words / sentences) : 0 };
}
