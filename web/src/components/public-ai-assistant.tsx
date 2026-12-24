"use client";

import { FormEvent, useState } from "react";
import { ArrowUpRight, MagnifyingGlass, ShieldCheck } from "@phosphor-icons/react";
import { getAssistantContent } from "@/lib/assistant-content";
import { useLocale } from "@/components/locale-provider";
import styles from "./public-ai-assistant.module.css";

type Evidence = {
  id: string;
  sourceUrl?: string;
  sourceLocale: string;
  title: string;
  heading?: string;
  excerpt: string;
  year?: number;
  publishedOn?: string;
  retrievedAt?: string;
  rules?: "before_2027" | "from_2027" | "check_year";
  metadata: Record<string, unknown>;
};

type AnswerData = {
  answer?: string;
  evidence: Evidence[];
  generated: boolean;
  fallbackCode?: "INSUFFICIENT_EVIDENCE" | "RETRIEVAL_UNAVAILABLE" | "GENERATION_UNAVAILABLE" | "GENERATION_UNGROUNDED";
};

function fallbackMessage(code: AnswerData["fallbackCode"], content: ReturnType<typeof getAssistantContent>) {
  if (code === "INSUFFICIENT_EVIDENCE") return content.noEvidence;
  if (code === "RETRIEVAL_UNAVAILABLE") return content.retrievalUnavailable;
  if (code === "GENERATION_UNGROUNDED") return content.generationUngrounded;
  return content.generationUnavailable;
}

/** When a source is from, and for P1 material which registration rules it describes. */
function evidenceDating(item: Evidence, content: ReturnType<typeof getAssistantContent>) {
  const parts: string[] = [];
  if (item.year) parts.push(`${content.dataYear}: ${item.year}`);
  if (item.publishedOn) parts.push(`${content.publishedOn}: ${item.publishedOn}`);
  else if (item.retrievedAt) parts.push(`${content.collectedOn}: ${item.retrievedAt.slice(0, 10)}`);
  if (item.rules) parts.push(content.rules[item.rules]);
  return parts.join(" · ");
}

export function PublicAiAssistant() {
  const locale = useLocale();
  const content = getAssistantContent(locale);
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState<AnswerData>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = query.trim();
    if (!question || loading) return;
    setLoading(true);
    setError("");
    setAnswer(undefined);
    try {
      const response = await fetch("/api/ai/answers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: question, locale }),
      });
      const payload = await response.json() as { data?: AnswerData };
      if (!response.ok || !payload.data) throw new Error("AI answer request failed");
      setAnswer(payload.data);
    } catch {
      setError(content.requestFailed);
    } finally {
      setLoading(false);
    }
  }

  return <section className={`container ${styles.page}`}>
    <header className={styles.hero}>
      <p className="eyebrow"><ShieldCheck size={16} weight="duotone" /> {content.eyebrow}</p>
      <h1>{content.title}</h1>
      <p>{content.description}</p>
    </header>
    <form className={styles.form} onSubmit={submit}>
      <label htmlFor="public-ai-question">{content.label}</label>
      <div className={styles.modeList} aria-label={content.eyebrow}>
        {content.modes.map((mode) => <button type="button" key={mode.label} onClick={() => { setQuery(mode.prompt); setAnswer(undefined); setError(""); }}>{mode.label}</button>)}
      </div>
      <div className={styles.inputRow}>
        <MagnifyingGlass size={22} aria-hidden="true" />
        <textarea id="public-ai-question" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={content.placeholder} maxLength={500} rows={3} />
        <button type="submit" disabled={loading || !query.trim()}>{loading ? content.loading : content.submit}</button>
      </div>
      <p className={styles.hint}>{content.requestHint}</p>
    </form>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {answer && <div className={styles.results}>
      <article className={styles.answer} aria-live="polite">
        <p className="eyebrow">{content.answer}</p>
        <p>{answer.generated ? answer.answer : fallbackMessage(answer.fallbackCode, content)}</p>
      </article>
      {answer.evidence.length > 0 && <section className={styles.sources} aria-labelledby="ai-evidence-heading">
        <h2 id="ai-evidence-heading">{content.sources}</h2>
        <ol>
          {answer.evidence.map((item) => <li key={item.id}>
            <span className={styles.sourceID}>{item.id}</span>
            <div><strong>{item.title}</strong>{item.heading && <small>{item.heading}</small>}{evidenceDating(item, content) && <small>{evidenceDating(item, content)}</small>}<p>{item.excerpt}</p><span>{content.sourceLanguage}: {item.sourceLocale}</span>{item.sourceUrl && <a href={item.sourceUrl} target="_blank" rel="noreferrer">{content.sourceLink} <ArrowUpRight size={14} /></a>}</div>
          </li>)}
        </ol>
      </section>}
    </div>}
  </section>;
}
