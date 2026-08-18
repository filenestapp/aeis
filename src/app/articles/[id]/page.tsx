import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { getContent } from "@/lib/api";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import styles from "../../content.module.css";

type Props = { params: Promise<{ id: string }> };
const date = (value: string) => new Intl.DateTimeFormat("zh-SG", { dateStyle: "long" }).format(new Date(value));
const contentId = (value: string) => /^\d+$/.test(value) ? Number(value) : null;

export async function generateMetadata({ params }: Props): Promise<Metadata> { const id = contentId((await params).id); const item = id ? await getContent(id) : null; return item ? { title: item.title, description: item.summary || item.body.slice(0, 155), alternates: { canonical: `/articles/${item.id}` }, openGraph: { type: "article", title: item.title, description: item.summary || item.body.slice(0, 155), url: `/articles/${item.id}` } } : { title: "内容未找到", robots: { index: false } }; }

export default async function ArticlePage({ params }: Props) {
  const id = contentId((await params).id); const item = id ? await getContent(id) : null; if (!item) notFound();
  const section = item.kind === "news" ? "教育资讯" : "升学知识库";
  const jsonLd = { "@context": "https://schema.org", "@type": item.kind === "news" ? "NewsArticle" : "Article", headline: item.title, description: item.summary || item.body.slice(0, 155), datePublished: item.publishedAt, dateModified: item.publishedAt, inLanguage: "zh-SG", mainEntityOfPage: `${SITE_URL}/articles/${item.id}`, author: { "@type": "Organization", name: SITE_NAME }, publisher: { "@type": "Organization", name: SITE_NAME } };
  return <article className={`container ${styles.article}`}><JsonLd data={jsonLd} /><nav className="breadcrumb"><Link href="/">首页</Link><span>›</span><Link href={item.kind === "news" ? "/news" : "/knowledge"}>{section}</Link><span>›</span><span>{item.title}</span></nav><header className="page-hero"><p className="eyebrow">{section}</p><h1>{item.title}</h1><p>{item.summary}</p><small>更新于：{date(item.publishedAt)}</small></header><div className={styles.articleBody}>{item.body.split(/\n{2,}/).filter(Boolean).map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div></article>;
}
