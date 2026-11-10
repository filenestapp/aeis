import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { localizedPath } from "@/lib/locale";
import { getLearningToolsContent } from "@/lib/learning-tools-content";
import { resolveQuestionBank } from "@/lib/question-bank-data";
import { getQuestionBankContent, type QuestionBankContent } from "@/lib/question-bank-content";
import type { QuestionBankItem } from "@/lib/api";
import { getRequestLocale } from "@/lib/request-locale";
import styles from "./question-bank.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return { title: getQuestionBankContent(locale).title };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstValue(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] || "" : value || "";
}

function integerValue(value: string): number | undefined {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function pageHref(locale: "zh-SG" | "en-SG", values: { grade?: number; subject?: string; year?: number; q?: string; offset: number }): string {
  const params = new URLSearchParams();
  if (values.grade) params.set("grade", String(values.grade));
  if (values.subject) params.set("subject", values.subject);
  if (values.year) params.set("year", String(values.year));
  if (values.q) params.set("q", values.q);
  if (values.offset) params.set("offset", String(values.offset));
  return `/${locale}/question-bank?${params}`;
}

function QuestionCard({ item, content }: { item: QuestionBankItem; content: QuestionBankContent }) {
  const answer = item.answerText || item.answer?.text || (item.answer?.value != null ? String(item.answer.value) : undefined);
  const assets = item.assets || [];
  return <article className={styles.card}>
    <div className={styles.cardMeta}><span>P{item.grade} · {item.subject}</span><span>{item.year || ""} · {content.typeLabels[item.questionType] || content.typeLabels.unknown}</span></div>
    <p className={styles.paper}>{item.sourceSchool ? `${content.sourceSchoolLabel}${item.sourceSchool}` : ""}{item.assessmentType ? ` · ${content.assessmentLabel}${item.assessmentType}` : ""}{item.paperTitle ? ` · ${item.paperTitle}` : ""}{item.sourcePages ? ` · ${content.sourcePagePrefix}${item.sourcePages}` : ""}</p>
    <h2><span title={item.questionNumber}>Q{item.questionNumber.match(/^\d+/)?.[0] || "—"}</span>{item.stem}</h2>
    {item.options.length > 0 && <ol className={styles.options}>{item.options.map((option) => <li key={`${item.id}-${option.key}`}><b>{option.key}</b><span>{option.text}</span></li>)}</ol>}
    {assets.length > 0 && <div className={styles.assets}><p>{content.sourceImageLabel}</p>{assets.map((asset, index) => <div className={styles.assetFrame} key={`${item.id}-asset-${index}`}><Image fill unoptimized sizes="(max-width: 680px) 100vw, 680px" src={asset.url.replace(/^\/api\/v1\//, "/api/")} alt={`Question ${item.questionNumber} source page ${asset.page}`} /></div>)}</div>}
    <details className={styles.answer}><summary>{content.answerLabel}</summary><div>{answer || content.answerPending}</div></details>
  </article>;
}

export default async function QuestionBankPage({ searchParams }: { searchParams?: SearchParams }) {
  const locale = await getRequestLocale();
  const content = getQuestionBankContent(locale);
  const values = searchParams ? await searchParams : {};
  const grade = integerValue(firstValue(values.grade));
  const year = integerValue(firstValue(values.year));
  const subject = firstValue(values.subject);
  const query = firstValue(values.q);
  const offset = integerValue(firstValue(values.offset)) || 0;
  const result = await resolveQuestionBank({ grade, subject, year, q: query, limit: 20, offset });
  const hasNext = offset + result.meta.count < result.meta.total;
  const hasPrevious = offset > 0;

  return <section className={styles.page}>
    <header className={styles.hero}>
      <p className="eyebrow">{content.eyebrow}</p>
      <h1>{content.title}</h1>
      <p>{content.description}</p>
      <Link href={localizedPath(locale,"/learn")}>{getLearningToolsContent(locale).planTitle} · {getLearningToolsContent(locale).mock} · {getLearningToolsContent(locale).photoTitle} →</Link>
    </header>

    <form className={styles.filters} method="get">
      <label><span>{content.gradeLabel}</span><select name="grade" defaultValue={grade || ""}><option value="">{content.gradeAll}</option>{content.grades.map((value) => <option value={value} key={value}>P{value}</option>)}</select></label>
      <label><span>{content.subjectLabel}</span><select name="subject" defaultValue={subject}><option value="">{content.subjectAll}</option>{content.subjects.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}</select></label>
      <label><span>{content.yearLabel}</span><select name="year" defaultValue={year || ""}><option value="">{content.yearAll}</option>{content.years.map((value) => <option value={value} key={value}>{value}</option>)}</select></label>
      <label className={styles.query}><span>{content.searchLabel}</span><input name="q" defaultValue={query} placeholder={content.searchPlaceholder} /></label>
      <button type="submit">{content.submitLabel}</button>
    </form>

    <div className={styles.summary}><strong>{result.meta.total.toLocaleString(locale)}{content.resultLabel}</strong><span>{result.meta.answerCount.toLocaleString(locale)}{content.answerCountSuffix}</span></div>
    {result.meta.pendingReview > 0 && <aside className={styles.reviewNote}><strong>{result.meta.pendingReview.toLocaleString("zh-SG")} {content.pendingLabel}</strong><span>{content.pendingDescription}</span></aside>}
    {result.data.length > 0 ? <div className={styles.list}>{result.data.map((item) => <QuestionCard item={item} content={content} key={item.id} />)}</div> : <div className={styles.empty}><h2>{result.meta.pendingReview > 0 ? content.pendingLabel : content.emptyTitle}</h2><p>{result.meta.pendingReview > 0 ? content.pendingDescription : content.emptyDescription}</p></div>}
    {(hasPrevious || hasNext) && <nav className={styles.pagination} aria-label={content.paginationLabel}>{hasPrevious ? <a href={pageHref(locale, { grade, subject, year, q: query, offset: Math.max(0, offset - 20) })}>{content.previous}</a> : <span />}{hasNext ? <a href={pageHref(locale, { grade, subject, year, q: query, offset: offset + 20 })}>{content.next}</a> : <span />}</nav>}
  </section>;
}
