import { useSearchParams } from "react-router-dom";
import { Scale } from "lucide-react";
import { PageHeader } from "../components/ui";

const UPDATED = "December 7, 2026";
const DOCS = { privacy: "Privacy Policy", terms: "Terms of Use", refunds: "Refund Policy", acceptable: "Acceptable Use" } as const;
type Doc = keyof typeof DOCS;

export default function Legal() {
  const [params, setParams] = useSearchParams();
  const doc = (params.get("doc") as Doc) in DOCS ? (params.get("doc") as Doc) : "privacy";
  return (
    <div className="pb-6">
      <PageHeader icon={<Scale className="h-5 w-5" />} title="Legal & policies" subtitle={`Plain-language policies. Last updated ${UPDATED}.`} />
      <div role="tablist" aria-label="Policies" className="mb-4 flex flex-wrap gap-1.5">
        {(Object.keys(DOCS) as Doc[]).map((d) => <button key={d} role="tab" aria-selected={doc === d} className={`chip px-4 py-2 text-sm ${doc === d ? "chip-active" : ""}`} onClick={() => setParams({ doc: d })}>{DOCS[d]}</button>)}
      </div>
      <article className="card prose-sx max-w-3xl p-8">
        <h2 className="!mt-0 text-2xl">{DOCS[doc]}</h2>
        {doc === "privacy" && <Privacy />}{doc === "terms" && <Terms />}{doc === "refunds" && <Refunds />}{doc === "acceptable" && <Acceptable />}
      </article>
    </div>
  );
}

function Privacy() {
  return (<>
    <p>Sentrix runs on your own computer. Its server stores data in a local SQLite database in your data folder; there is no Sentrix cloud account and no telemetry.</p>
    <h3>What is stored locally</h3>
    <ul><li>Settings, conversations (if “Save history” is on), memory items you approve, notes, decks, documents and revisions, lessons, assignments, saved items and usage counts (token totals, not content).</li>
      <li>Analytics: the Analytics page is calculated on demand on your device from the data above (timestamps, counts and quiz results). Sentrix adds no tracking, no analytics SDK and no third-party analytics, and the figures are never uploaded. Exporting a CSV saves it only where you choose.</li>
      <li>API keys, encrypted with AES-256-GCM. The browser never receives a key back; only a masked hint.</li></ul>
    <h3>What is never stored</h3>
    <ul><li>Screenshots and screen captures. They are sent for analysis and discarded; they are not written to disk or saved in history.</li>
      <li>Recordings. Sentrix does not record your screen, microphone or camera.</li></ul>
    <h3>What leaves your device</h3>
    <p>When you use an AI feature, the text or image you submit goes to the AI provider you configured (for example Anthropic or OpenAI) under that provider’s terms and privacy policy. Research sends your query to the provider’s web search tool. Nothing is sent until you act.</p>
    <h3>Your controls</h3>
    <ul><li>Turn off history, memory and screen capture in Command Center → Privacy.</li><li>Set a retention period; older conversations are deleted automatically.</li>
      <li>Delete conversations, memory, or everything at any time. Deleting the data folder removes all local data.</li>
      <li>Session cleanup clears sessions on sleep, lock or shutdown when enabled.</li></ul>
    <h3>Children and schools</h3>
    <p>If you use Sentrix for school, follow your school’s rules. Sentrix does not hide from, disable or evade school monitoring tools, and it is disabled on secure testing platforms such as Bluebook.</p>
    <h3>Contact</h3><p>Questions about this policy: open an issue in the project repository.</p>
  </>);
}
function Terms() {
  return (<>
    <p>Sentrix is provided “as is”, without warranty. AI output can be wrong; check important facts, math and citations.</p>
    <h3>Your responsibilities</h3>
    <ul><li>Keep your API keys and passcode secure. You are responsible for charges your provider bills to your key.</li>
      <li>Follow the rules of your school, employer and the sites you use, including academic-integrity policies.</li>
      <li>Do not use Sentrix to break the law or to harm others.</li></ul>
    <h3>Third-party services</h3><p>AI providers and websites are governed by their own terms. Sentrix is not affiliated with Kahoot!, Blooket, IXL, Khan Academy, Quizlet, Google, Edgenuity, Edpuzzle or College Board; names are used only to identify platforms.</p>
    <h3>Limitation of liability</h3><p>To the extent the law allows, the authors are not liable for indirect or consequential damages arising from use of the software.</p>
  </>);
}
function Refunds() {
  return (<>
    <p>Sentrix itself is free to use. You are never charged by Sentrix, so there is nothing to refund from us.</p>
    <h3>AI provider charges</h3>
    <p>AI usage is billed directly by the provider whose API key you add (for example Anthropic or OpenAI). Those charges, and any refunds or credits, are handled by that provider under its own billing and refund policy. Command Center → Usage shows request and token counts to help you track spend.</p>
    <h3>If a paid edition is offered in the future</h3>
    <p>Any paid plan will state its price before purchase, can be cancelled at any time, and will offer a full refund on request within 14 days of the first charge. This policy will be updated before any charge is introduced.</p>
  </>);
}
function Acceptable() {
  return (<>
    <p>Sentrix is a study and productivity companion. It is built to help you understand, practise and write better — not to get around rules.</p>
    <h3>What Sentrix will not do</h3>
    <ul><li>Bypass operating-system security, school device restrictions, browser protections or monitoring software.</li>
      <li>Hide from, disable or evade monitoring tools, or claim that nobody is watching.</li>
      <li>Automatically answer or submit graded assessments. Answers are shown to you; you decide what to do.</li>
      <li>Rewrite text for the purpose of evading AI-detection systems. “Humanize” improves clarity and natural flow and shows every change.</li>
      <li>Run on secure testing environments such as Bluebook, LockDown Browser, Safe Exam Browser or proctored exams.</li></ul>
    <h3>Teach-first on assessments</h3><p>On platforms where work is likely graded, Sentrix explains the concept first and hides the answer behind “Reveal answer”. You can change this in Command Center, but your school’s policy still applies.</p>
  </>);
}
