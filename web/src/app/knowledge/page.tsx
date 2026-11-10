import type { Metadata } from "next";
import Link from "next/link";
import type { ContentDocument } from "@/lib/api";
import { getContentList } from "@/lib/api";
import { getKnowledgeContent } from "@/lib/knowledge-content";
import { localizedPath } from "@/lib/locale";
import { getRequestLocale } from "@/lib/request-locale";
import styles from "./knowledge.module.css";
import { localeAlternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const content = getKnowledgeContent(locale);
  return { title: content.metadata.title, description: content.metadata.description, alternates: localeAlternates(locale, "/knowledge") };
}

function matchesTrack(item: ContentDocument, matchPattern: string) {
  return new RegExp(matchPattern, "i").test(`${item.title} ${item.summary || ""} ${item.topics.join(" ")}`);
}

export default async function KnowledgePage() {
  const locale = await getRequestLocale();
  const content = getKnowledgeContent(locale);
  const [first, second] = await Promise.all([
    getContentList("admission", { limit: 100, locale }),
    getContentList("admission", { limit: 100, offset: 100, locale }),
  ]);
  const documents = [...first.data, ...second.data];

  return <section className={`container ${styles.page}`}>
    <header className={styles.hero}><p className="eyebrow">{content.hero.eyebrow}</p><h1>{content.hero.title.split("\n").map((line, index) => <span key={line}>{index > 0 && <br />}{line}</span>)}</h1><p>{content.hero.description}</p></header>
    <nav className={styles.journey} aria-label={content.journeyLabel}>{content.tracks.slice(0, 4).map((track, index) => <a href={`#${track.id}`} key={track.id}><span>0{index + 1}</span><strong>{track.stage}</strong><small>{track.title}</small></a>)}</nav>
    <div className={styles.tracks}>{content.tracks.map((track, index) => { const resources = documents.filter((item) => matchesTrack(item, track.matchPattern)).slice(0, 3); return <section className={styles.track} id={track.id} key={track.id}><div className={styles.trackIntro}><p>{content.stagePrefix(index + 1, track.stage)}</p><h2>{track.title}</h2><p>{track.description}</p><div className={styles.actions}><Link href={localizedPath(locale, track.dataHref)}>{track.dataLabel} →</Link><Link href={localizedPath(locale, track.guideHref)}>{track.guideLabel} →</Link></div></div><div className={styles.reading}><p className="eyebrow">{content.reading.eyebrow}</p><strong>{track.nextStep}</strong>{resources.length > 0 ? <ol>{resources.map((item) => <li key={item.id}><Link href={localizedPath(locale, `/articles/${item.id}`)}><span>{item.title}</span><small>{item.summary || item.body.slice(0, 105)}</small></Link></li>)}</ol> : <p className={styles.pending}>{content.reading.pending}</p>}</div></section>; })}</div>
    <aside className={styles.note}><strong>{content.note.title}</strong><span>{content.note.description}</span><Link href={localizedPath(locale, "/guides/primary-syllabus")}>{content.note.syllabus}</Link><Link href={localizedPath(locale, "/methodology")}>{content.note.methodology}</Link></aside>
  </section>;
}
