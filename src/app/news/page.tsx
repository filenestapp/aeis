import type { Metadata } from "next";
import Link from "next/link";
import { getContentList } from "@/lib/api";
import { getContentPageContent } from "@/lib/content-page-content";
import { localizedPath } from "@/lib/locale";
import { getRequestLocale } from "@/lib/request-locale";
import styles from "../content.module.css";

type Props = { searchParams: Promise<{ page?: string }> };
const PAGE_SIZE = 24;
const date = (value: string, locale: string) => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(value));

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const copy = getContentPageContent(locale).news;
  return { title: copy.metadataTitle, description: copy.metadataDescription, alternates: { canonical: localizedPath(locale, "/news"), languages: { "zh-SG": "/zh-SG/news", "en-SG": "/en-SG/news" } } };
}

export default async function NewsPage({ searchParams }: Props) {
  const locale = await getRequestLocale();
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const result = await getContentList("news", { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE, locale });
  const pages = Math.ceil(result.meta.total / PAGE_SIZE);
  const copy = getContentPageContent(locale).news;
  const pageLabel = `${copy.page} ${page} / ${pages} ${copy.pageSuffix}`.trim();
  return <section className={`container ${styles.index}`}><p className="eyebrow">{copy.eyebrow}</p><h1 className="section-title">{copy.title}</h1><p className={styles.intro}>{copy.intro}</p><div className={styles.grid}>{result.data.map((item) => <Link className={styles.card} href={localizedPath(locale, `/articles/${item.id}`)} key={item.id}><h2>{item.title}</h2><p>{item.summary || item.body.slice(0, 140)}</p><div className={styles.meta}><span>{date(item.publishedAt, locale)}</span><span>{copy.read}</span></div></Link>)}</div>{result.data.length === 0 && <p className={styles.empty}>{copy.empty}</p>}{pages > 1 && <nav className={styles.pagination} aria-label={copy.paginationLabel}>{page > 1 ? <Link href={localizedPath(locale, `/news?page=${page - 1}`)}>{copy.previous}</Link> : <span />}<span>{pageLabel}</span>{page < pages ? <Link href={localizedPath(locale, `/news?page=${page + 1}`)}>{copy.next}</Link> : <span />}</nav>}</section>;
}
