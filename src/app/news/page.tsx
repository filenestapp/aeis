import type { Metadata } from "next";
import Link from "next/link";
import { getContentList } from "@/lib/api";
import styles from "../content.module.css";

export const metadata: Metadata = { title: "教育资讯", description: "新加坡教育政策、学校与升学相关的最新资讯。", alternates: { canonical: "/news" } };
type Props = { searchParams: Promise<{ page?: string }> };
const PAGE_SIZE = 24;
const date = (value: string) => new Intl.DateTimeFormat("zh-SG", { dateStyle: "medium" }).format(new Date(value));

export default async function NewsPage({ searchParams }: Props) {
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const result = await getContentList("news", { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE });
  const pages = Math.ceil(result.meta.total / PAGE_SIZE);
  return <section className={`container ${styles.index}`}><p className="eyebrow">Education updates</p><h1 className="section-title">教育资讯</h1><p className={styles.intro}>关注影响学生、家长与学校的重要教育动态。每一篇资讯均可在站内阅读完整内容。</p><div className={styles.grid}>{result.data.map((item) => <Link className={styles.card} href={`/articles/${item.id}`} key={item.id}><h2>{item.title}</h2><p>{item.summary || item.body.slice(0, 140)}</p><div className={styles.meta}><span>{date(item.publishedAt)}</span><span>阅读详情 →</span></div></Link>)}</div>{result.data.length === 0 && <p className={styles.empty}>暂时没有可显示的资讯。</p>}{pages > 1 && <nav className={styles.pagination} aria-label="教育资讯分页">{page > 1 ? <Link href={`/news?page=${page - 1}`}>← 更新资讯</Link> : <span />}<span>第 {page} / {pages} 页</span>{page < pages ? <Link href={`/news?page=${page + 1}`}>更多资讯 →</Link> : <span />}</nav>}</section>;
}
