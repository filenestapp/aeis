"use client";

import { useState } from "react";
import { Check, CircleNotch, X } from "@phosphor-icons/react";
import type { GradingAppeal } from "@/lib/grading-contract";
import { createIdempotencyKey } from "@/lib/idempotency-key";
import { getGradingContent, type GradingContent } from "@/lib/grading-content";
import { useLocale } from "./locale-provider";
import styles from "./grading-appeal-queue.module.css";

function requestKey(prefix: string) {
  return createIdempotencyKey(prefix);
}

function statusLabel(status: string, content: GradingContent) {
  if (status === "in_review") return content.inReview;
  if (status === "accepted") return content.accepted;
  if (status === "rejected") return content.rejected;
  return content.queued;
}

export function GradingAppealQueue({ initialAppeals }: Readonly<{ initialAppeals: GradingAppeal[] }>) {
  const content = getGradingContent(useLocale());
  const [appeals, setAppeals] = useState(initialAppeals);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scores, setScores] = useState<Record<string, string>>(() => Object.fromEntries(initialAppeals.map((appeal) => [appeal.id, String(appeal.requestedScore ?? appeal.reviewScore ?? appeal.reviewMaxScore)])));
  const [notes, setNotes] = useState<Record<string, string>>({});

  async function claim(appeal: GradingAppeal) {
    if (busy) return;
    setBusy(`claim:${appeal.id}`); setError(null);
    try {
      const response = await fetch(`/api/grading/appeals/${encodeURIComponent(appeal.id)}/claim`, {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": requestKey("appeal-claim") }, body: "{}",
      });
      const payload = await response.json() as { data?: GradingAppeal };
      if (!response.ok || !payload.data) { setError(content.serviceError); return; }
      setAppeals((current) => current.map((item) => item.id === appeal.id ? payload.data! : item));
    } catch { setError(content.serviceError); } finally { setBusy(null); }
  }

  async function resolve(appeal: GradingAppeal, status: "accepted" | "rejected") {
    if (busy) return;
    const score = Number(scores[appeal.id]);
    if (status === "accepted" && (!Number.isFinite(score) || score < 0 || score > appeal.reviewMaxScore)) { setError(content.invalidScore); return; }
    setBusy(`resolve:${appeal.id}`); setError(null);
    try {
      const response = await fetch(`/api/grading/appeals/${encodeURIComponent(appeal.id)}/resolve`, {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": requestKey("appeal-resolve") },
        body: JSON.stringify({ status, score: status === "accepted" ? score : undefined, note: notes[appeal.id] ?? "" }),
      });
      const payload = await response.json() as { data?: GradingAppeal };
      if (!response.ok || !payload.data) { setError(content.serviceError); return; }
      setAppeals((current) => current.map((item) => item.id === appeal.id ? payload.data! : item));
    } catch { setError(content.serviceError); } finally { setBusy(null); }
  }

  return <section className={styles.card} aria-label={content.appealsTitle}>
    <header className={styles.heading}><div><p className="eyebrow">{content.appealsTitle}</p><h2>{content.appealsIntro}</h2></div></header>
    <div className={styles.body}>
      {error && <div className={styles.error} role="alert">{error}</div>}
      {appeals.length === 0 && <div className={styles.empty}><strong>{content.appealEmptyTitle}</strong><p>{content.appealEmptyBody}</p></div>}
      <div className={styles.list}>{appeals.map((appeal) => {
        const active = appeal.status === "in_review";
        const resolved = appeal.status === "accepted" || appeal.status === "rejected";
        return <article key={appeal.id} className={styles.item}>
          <div className={styles.top}><span className={`${styles.status} ${styles[`status_${appeal.status}`] ?? ""}`}>{statusLabel(appeal.status, content)}</span><strong>{appeal.reviewScore ?? "—"} / {appeal.reviewMaxScore}</strong></div>
          <dl><div><dt>{content.question}</dt><dd>{appeal.questionStem}</dd></div><div><dt>{content.appealReason}</dt><dd>{appeal.reason}</dd></div><div><dt>{content.requestedScore}</dt><dd>{appeal.requestedScore ?? "—"}</dd></div></dl>
          {!resolved && !active && <button type="button" className={styles.primary} disabled={Boolean(busy)} onClick={() => claim(appeal)}>{busy === `claim:${appeal.id}` ? <CircleNotch size={16} className={styles.spinner} /> : <Check size={16} />}{busy === `claim:${appeal.id}` ? content.claiming : content.claim}</button>}
          {active && <div className={styles.form}><label><span>{content.score} ({content.maxScore} {appeal.reviewMaxScore})</span><input type="number" min="0" max={appeal.reviewMaxScore} step="0.5" value={scores[appeal.id] ?? ""} onChange={(event) => setScores((current) => ({ ...current, [appeal.id]: event.target.value }))} /></label><label><span>{content.note}</span><textarea value={notes[appeal.id] ?? ""} placeholder={content.notePlaceholder} onChange={(event) => setNotes((current) => ({ ...current, [appeal.id]: event.target.value }))} /></label><div className={styles.actions}><button type="button" className={styles.approve} disabled={Boolean(busy)} onClick={() => resolve(appeal, "accepted")}>{busy === `resolve:${appeal.id}` ? <CircleNotch size={16} className={styles.spinner} /> : <Check size={16} />}{busy === `resolve:${appeal.id}` ? content.resolving : content.acceptAppeal}</button><button type="button" className={styles.reject} disabled={Boolean(busy)} onClick={() => resolve(appeal, "rejected")}><X size={16} />{content.rejectAppeal}</button></div></div>}
        </article>;
      })}</div>
    </div>
  </section>;
}
