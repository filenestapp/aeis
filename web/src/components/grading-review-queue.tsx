"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Check, CircleNotch, X } from "@phosphor-icons/react";
import type { GradingReview } from "@/lib/grading-contract";
import { getGradingContent, type GradingContent } from "@/lib/grading-content";
import { createIdempotencyKey } from "@/lib/idempotency-key";
import { localizedPath } from "@/lib/locale";
import { useLocale } from "./locale-provider";
import styles from "./grading-review-queue.module.css";

function requestKey(prefix: string) {
  return createIdempotencyKey(prefix);
}

function statusLabel(status: string, content: GradingContent) {
  if (status === "in_review") return content.inReview;
  if (status === "approved") return content.approved;
  if (status === "rejected") return content.rejected;
  return content.queued;
}

function answerText(review: GradingReview) {
  const value = review.response?.value;
  return value === undefined || value === null ? "—" : String(value);
}

export function GradingReviewQueue({ initialReviews }: Readonly<{ initialReviews: GradingReview[] }>) {
  const locale = useLocale();
  const content = getGradingContent(locale);
  const [reviews, setReviews] = useState(initialReviews);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [scores, setScores] = useState<Record<string, string>>(() => Object.fromEntries(initialReviews.map((review) => [review.id, String(review.finalMaxScore)])));

  async function claim(review: GradingReview) {
    if (busy) return;
    setBusy(`claim:${review.id}`); setError(null);
    try {
      const response = await fetch(`/api/grading/reviews/${encodeURIComponent(review.id)}/claim`, {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": requestKey("grading-claim") }, body: "{}",
      });
      const payload = await response.json() as { data?: GradingReview };
      if (!response.ok || !payload.data) { setError(content.serviceError); return; }
      setReviews((current) => current.map((item) => item.id === review.id ? payload.data! : item));
    } catch { setError(content.serviceError); } finally { setBusy(null); }
  }

  async function resolve(review: GradingReview, status: "approved" | "rejected") {
    if (busy) return;
    const score = Number(scores[review.id]);
    if (status === "approved" && (!Number.isFinite(score) || score < 0 || score > review.finalMaxScore)) { setError(content.invalidScore); return; }
    setBusy(`resolve:${review.id}`); setError(null);
    try {
      const response = await fetch(`/api/grading/reviews/${encodeURIComponent(review.id)}/resolve`, {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": requestKey("grading-resolve") },
        body: JSON.stringify({ status, score: status === "approved" ? score : undefined, note: notes[review.id] ?? "" }),
      });
      const payload = await response.json() as { data?: GradingReview };
      if (!response.ok || !payload.data) { setError(content.serviceError); return; }
      setReviews((current) => current.map((item) => item.id === review.id ? payload.data! : item));
    } catch { setError(content.serviceError); } finally { setBusy(null); }
  }

  return <section className={styles.card} aria-label={content.title}>
    <header className={styles.heading}><div><p className="eyebrow">{content.eyebrow}</p><h1>{content.title}</h1><p>{content.intro}</p></div><Link className={styles.back} href={localizedPath(locale, "/learn")}><ArrowLeft size={16} />{content.backToLearning}</Link></header>
    <div className={styles.body}>
      {error && <div className={styles.error} role="alert">{error}</div>}
      {reviews.length === 0 && <div className={styles.empty}><h2>{content.emptyTitle}</h2><p>{content.emptyBody}</p></div>}
      <div className={styles.list}>{reviews.map((review) => {
        const active = review.status === "in_review";
        const resolved = review.status === "approved" || review.status === "rejected";
        return <article key={review.id} className={styles.review}>
          <div className={styles.reviewHeader}><div><span className={`${styles.status} ${styles[`status_${review.status}`] ?? ""}`}>{statusLabel(review.status, content)}</span><span className={styles.node}>{review.nodeKey || "—"}</span></div>{review.finalScore !== undefined && <strong>{review.finalScore} / {review.finalMaxScore}</strong>}</div>
          <dl className={styles.details}><div><dt>{content.question}</dt><dd>{review.questionStem}</dd></div><div><dt>{content.answer}</dt><dd className={styles.answer}>{answerText(review)}</dd></div><div><dt>{content.reason}</dt><dd>{review.reason}</dd></div></dl>
          {review.proposedResult?.criteria && review.proposedResult.criteria.length > 0 && <div className={styles.proposal}><div className={styles.proposalHeader}><strong>{content.proposalTitle}</strong><span>{content.suggestedScore} {review.proposedScore ?? review.proposedResult.score ?? 0} / {review.finalMaxScore} · {content.confidence} {Math.round((review.proposedResult.confidence ?? 0) * 100)}%</span></div><ul>{review.proposedResult.criteria.map((criterion) => <li key={criterion.id ?? criterion.criterion}><span>{criterion.status === "met" ? "✓" : criterion.status === "partial" ? "~" : "!"}</span><div><strong>{criterion.criterion}</strong><small>{criterion.evidence}</small></div></li>)}</ul>{review.proposedResult.feedback && <p>{content.proposalFeedback}: {review.proposedResult.feedback}</p>}</div>}
          {!resolved && !active && <button type="button" className={styles.primary} onClick={() => claim(review)} disabled={Boolean(busy)}>{busy === `claim:${review.id}` ? <CircleNotch size={16} className={styles.spinner} /> : <Check size={16} />}{busy === `claim:${review.id}` ? content.claiming : content.claim}</button>}
          {active && <div className={styles.form}><label><span>{content.score} ({content.maxScore} {review.finalMaxScore})</span><input type="number" min="0" max={review.finalMaxScore} step="0.5" value={scores[review.id] ?? ""} onChange={(event) => setScores((current) => ({ ...current, [review.id]: event.target.value }))} /></label><label><span>{content.note}</span><textarea value={notes[review.id] ?? ""} placeholder={content.notePlaceholder} onChange={(event) => setNotes((current) => ({ ...current, [review.id]: event.target.value }))} /></label><div className={styles.actions}><button type="button" className={styles.approve} onClick={() => resolve(review, "approved")} disabled={Boolean(busy)}>{busy === `resolve:${review.id}` ? <CircleNotch size={16} className={styles.spinner} /> : <Check size={16} />}{busy === `resolve:${review.id}` ? content.resolving : content.approve}</button><button type="button" className={styles.reject} onClick={() => resolve(review, "rejected")} disabled={Boolean(busy)}><X size={16} />{content.reject}</button></div></div>}
        </article>;
      })}</div>
    </div>
  </section>;
}
