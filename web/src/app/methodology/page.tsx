import type { Metadata } from "next";
import { getMethodologyContent } from "@/lib/methodology-content";
import { getRequestLocale } from "@/lib/request-locale";
import { localeAlternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const content = getMethodologyContent(locale);
  return { title: content.metadata.title, description: content.metadata.description, alternates: localeAlternates(locale, "/methodology") };
}

export default async function Methodology() {
  const locale = await getRequestLocale();
  const content = getMethodologyContent(locale);
  return <article className="container content-page"><header className="page-hero"><p className="eyebrow">{content.hero.eyebrow}</p><h1>{content.hero.title}</h1><p>{content.hero.description}</p></header>{content.sections.map((section, index) => <section key={section.title}><h2 className={index === 0 ? "section-title" : undefined}>{section.title}</h2><p className={index === 0 ? "muted" : undefined}>{section.description}</p></section>)}</article>;
}
