import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CalendarBlank, Compass, GraduationCap, MapTrifold, Scales, Sparkle } from "@phosphor-icons/react/dist/ssr";
import { JsonLd } from "@/components/json-ld";
import { PublicPathwayExplorer } from "@/components/public-pathway-explorer";
import { getPathwayContent, pathwayStageKeys } from "@/lib/pathway-content";
import { localizedPath } from "@/lib/locale";
import { getRequestLocale } from "@/lib/request-locale";
import { getSiteName, SITE_URL } from "@/lib/site";
import styles from "./pathways.module.css";
import { localeAlternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const content = getPathwayContent(locale);
  const siteName = getSiteName(locale);
  return { title: content.metadata.title, description: content.metadata.description, alternates: localeAlternates(locale, "/pathways"), openGraph: { type: "website", url: `/${locale}/pathways`, title: `${content.metadata.title}｜${siteName}`, description: content.metadata.socialDescription, images: [{ url: "/assets/pathway-family.png", width: 480, height: 320, alt: content.metadata.imageAlt }] } };
}

export default async function PathwaysPage({ searchParams }: { searchParams: Promise<{ stage?: string }> }) {
  const [locale, params] = await Promise.all([getRequestLocale(), searchParams]);
  const content = getPathwayContent(locale);
  const initialStage = pathwayStageKeys.includes(params.stage as (typeof pathwayStageKeys)[number]) ? params.stage! : "primary";
  const stages = pathwayStageKeys.map((key) => ({ key, ...content.stages[key] }));
  const structuredData = [
    { "@context": "https://schema.org", "@type": "WebPage", name: content.breadcrumb.current, description: content.metadata.description, url: `${SITE_URL}/${locale}/pathways`, inLanguage: locale, isPartOf: { "@type": "WebSite", name: getSiteName(locale), url: SITE_URL } },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: content.breadcrumb.home, item: `${SITE_URL}/${locale}` }, { "@type": "ListItem", position: 2, name: content.breadcrumb.current, item: `${SITE_URL}/${locale}/pathways` }] },
    { "@context": "https://schema.org", "@type": "ItemList", name: content.breadcrumb.current, numberOfItems: stages.length, itemListElement: stages.map((stage, index) => ({ "@type": "ListItem", position: index + 1, name: stage.title, description: stage.description, url: `${SITE_URL}/${locale}/pathways?stage=${stage.key}` })) },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: content.faq.items.map((item) => ({ "@type": "Question", name: item.question, acceptedAnswer: { "@type": "Answer", text: item.answer } })) },
  ];

  return <div className={styles.page}>
    <JsonLd data={structuredData} />
    <div className="container">
      <nav className="breadcrumb"><Link href={localizedPath(locale, "/")}>{content.breadcrumb.home}</Link><span>›</span><span>{content.breadcrumb.current}</span></nav>
      <header className={styles.hero}>
        <div className={styles.heroCopy}><p className="eyebrow">{content.hero.eyebrow}</p><h1>{content.hero.title}</h1><p>{content.hero.description}</p><div className={styles.heroActions}><Link href={localizedPath(locale, "/schools")}>{content.hero.schools} <ArrowRight size={16} /></Link><Link href={localizedPath(locale, "/calendar")}>{content.hero.calendar} <CalendarBlank size={16} /></Link><span><Sparkle size={16} />{content.hero.noSignIn}</span></div></div>
        <div className={styles.heroNote}><Compass size={31} weight="duotone" /><strong>{content.hero.noteTitle}</strong><small>{content.hero.noteDescription}</small></div>
      </header>
    </div>

    <PublicPathwayExplorer initialStage={initialStage} />

    <div className="container">
      <section className={styles.stageDirectory} aria-labelledby="stage-directory-title"><div><p className="eyebrow">{content.directory.eyebrow}</p><h2 id="stage-directory-title">{content.directory.title}</h2><p>{content.directory.description}</p></div><div className={styles.stageDirectoryGrid}>{stages.map((stage) => <Link href={localizedPath(locale, `/pathways?stage=${stage.key}`)} key={stage.key}><span>{stage.label}</span><strong>{stage.title}</strong><small>{stage.description}</small><ArrowRight size={15} /></Link>)}</div></section>
      <section className={styles.seoGuide} aria-labelledby="pathway-guide-title"><div><p className="eyebrow">{content.guide.eyebrow}</p><h2 id="pathway-guide-title">{content.guide.title}</h2></div><div className={styles.guideGrid}>{content.guide.cards.map((card, index) => <article key={card.title}>{index === 0 ? <MapTrifold size={23} weight="duotone" /> : index === 1 ? <Scales size={23} weight="duotone" /> : <GraduationCap size={23} weight="duotone" />}<h3>{card.title}</h3><p>{card.description}</p></article>)}</div></section>
      <section className={styles.conversionCard}><div><p className="eyebrow">{content.conversion.eyebrow}</p><h2>{content.conversion.title}</h2><p>{content.conversion.description}</p></div><div className={styles.conversionActions}><Link href={localizedPath(locale, "/login")}>{content.conversion.createProfile} <ArrowRight size={17} /></Link><Link href={localizedPath(locale, "/compare")}>{content.conversion.compare} <Scales size={17} /></Link></div></section>
      <section className={styles.faq} aria-labelledby="pathway-faq-title"><div><p className="eyebrow">{content.faq.eyebrow}</p><h2 id="pathway-faq-title">{content.faq.title}</h2></div><div className={styles.faqList}>{content.faq.items.map((item, index) => <details open={index === 0} key={item.question}><summary>{item.question}</summary><p>{item.answer}</p></details>)}</div></section>
    </div>
  </div>;
}
