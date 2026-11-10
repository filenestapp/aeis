import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { getContent } from "@/lib/api";
import { getContentPageContent } from "@/lib/content-page-content";
import { localizedPath } from "@/lib/locale";
import { getRequestLocale } from "@/lib/request-locale";
import { getSiteName, SITE_URL } from "@/lib/site";
import styles from "../../content.module.css";
import { defaultShareImages, localeAlternates } from "@/lib/seo";
import { getSiteMetadataContent } from "@/lib/site-metadata-content";

type Props = { params: Promise<{ id: string }> };
const date = (value: string, locale: string) => new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(value));
const contentId = (value: string) => /^\d+$/.test(value) ? Number(value) : null;

export async function generateMetadata({ params }: Props): Promise<Metadata> { const locale = await getRequestLocale(); const id = contentId((await params).id); const item = id ? await getContent(id, locale) : null; const copy = getContentPageContent(locale).article; return item ? { title: item.title, description: item.summary || item.body.slice(0, 155), alternates: localeAlternates(locale, `/articles/${item.id}`), openGraph: { images: defaultShareImages(getSiteMetadataContent(locale).imageAlt), type: "article", title: item.title, description: item.summary || item.body.slice(0, 155), url: localizedPath(locale, `/articles/${item.id}`) } } : { title: copy.notFound, robots: { index: false } }; }

export default async function ArticlePage({ params }: Props) {
  const locale = await getRequestLocale();
  const siteName = getSiteName(locale);
  const id = contentId((await params).id); const item = id ? await getContent(id, locale) : null; if (!item) notFound();
  const copy = getContentPageContent(locale).article;
  const section = item.kind === "news" ? copy.news : copy.knowledge;
  const articleURL = `${SITE_URL}${localizedPath(locale, `/articles/${item.id}`)}`;
  const jsonLd = { "@context": "https://schema.org", "@type": item.kind === "news" ? "NewsArticle" : "Article", headline: item.title, description: item.summary || item.body.slice(0, 155), datePublished: item.publishedAt, dateModified: item.publishedAt, inLanguage: item.locale, mainEntityOfPage: articleURL, author: { "@type": "Organization", name: siteName }, publisher: { "@type": "Organization", name: siteName } };
  return <article className={`container ${styles.article}`}><JsonLd data={jsonLd} /><nav className="breadcrumb"><Link href={localizedPath(locale, "/")}>{copy.home}</Link><span>›</span><Link href={localizedPath(locale, item.kind === "news" ? "/news" : "/knowledge")}>{section}</Link><span>›</span><span>{item.title}</span></nav><header className="page-hero"><p className="eyebrow">{section}</p><h1>{item.title}</h1><p>{item.summary}</p><small>{copy.updated}: {date(item.publishedAt, locale)}</small></header><div className={styles.articleBody}>{item.body.split(/\n{2,}/).filter(Boolean).map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div></article>;
}
