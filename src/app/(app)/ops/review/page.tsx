import type { Metadata } from "next";
import { GradingReviewQueue } from "@/components/grading-review-queue";
import { GradingAppealQueue } from "@/components/grading-appeal-queue";
import { getGradingContent } from "@/lib/grading-content";
import { resolveCurrentContext } from "@/lib/auth-session";
import { resolveGradingAppeals, resolveGradingReviews } from "@/lib/grading-data";
import { getRequestLocale } from "@/lib/request-locale";
import styles from "../../learn/learn.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return { title: getGradingContent(locale).title };
}

export default async function GradingReviewPage() {
  const locale = await getRequestLocale();
  const content = getGradingContent(locale);
  const context = await resolveCurrentContext();
  if (context.state !== "authenticated") return null;
  if (context.context.family.role !== "family_owner" && context.context.family.role !== "guardian") {
    return <section className={styles.empty}><p className="eyebrow">{content.eyebrow}</p><h1>{content.unavailableTitle}</h1><p>{content.unavailableBody}</p></section>;
  }
  const [reviews, appeals] = await Promise.all([resolveGradingReviews(), resolveGradingAppeals()]);
  if (reviews.state !== "ready" || appeals.state !== "ready") return <section className={styles.empty}><p className="eyebrow">{content.eyebrow}</p><h1>{content.unavailableTitle}</h1><p>{content.unavailableBody}</p></section>;
  return <div className={styles.page}><header className={styles.hero}><p className="eyebrow">{content.eyebrow}</p><h1>{content.title}</h1><p>{content.intro}</p></header><GradingReviewQueue initialReviews={reviews.data} /><GradingAppealQueue initialAppeals={appeals.data} /></div>;
}
