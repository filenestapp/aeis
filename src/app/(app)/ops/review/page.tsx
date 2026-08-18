import type { Metadata } from "next";
import { GradingReviewQueue } from "@/components/grading-review-queue";
import { GradingAppealQueue } from "@/components/grading-appeal-queue";
import { gradingContent as content } from "@/lib/grading-content.zh-SG";
import { resolveCurrentContext } from "@/lib/auth-session";
import { resolveGradingAppeals, resolveGradingReviews } from "@/lib/grading-data";
import styles from "../../learn/learn.module.css";

export const metadata: Metadata = { title: "开放题复核" };

export default async function GradingReviewPage() {
  const context = await resolveCurrentContext();
  if (context.state !== "authenticated") return null;
  if (context.context.family.role !== "family_owner" && context.context.family.role !== "guardian") {
    return <section className={styles.empty}><p className="eyebrow">{content.eyebrow}</p><h1>{content.unavailableTitle}</h1><p>{content.unavailableBody}</p></section>;
  }
  const [reviews, appeals] = await Promise.all([resolveGradingReviews(), resolveGradingAppeals()]);
  if (reviews.state !== "ready" || appeals.state !== "ready") return <section className={styles.empty}><p className="eyebrow">{content.eyebrow}</p><h1>{content.unavailableTitle}</h1><p>{content.unavailableBody}</p></section>;
  return <div className={styles.page}><header className={styles.hero}><p className="eyebrow">{content.eyebrow}</p><h1>{content.title}</h1><p>{content.intro}</p></header><GradingReviewQueue initialReviews={reviews.data} /><GradingAppealQueue initialAppeals={appeals.data} /></div>;
}
