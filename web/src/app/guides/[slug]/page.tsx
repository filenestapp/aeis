import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { P1RegistrationTopic } from "@/components/p1-registration-topic";
import { P1RuleChange } from "@/components/p1-rule-change";
import { PSLECutoffTopic } from "@/components/psle-cutoff-topic";
import { PrimarySyllabusTopic } from "@/components/primary-syllabus-topic";
import { getP1Registration, getP1RegistrationWindows, getPSLECutoffs, getSyllabuses } from "@/lib/api";
import { findGuideForLocale, guides } from "@/lib/guides";
import { getGuidePageContent } from "@/lib/guide-page-content";
import { localizedPath } from "@/lib/locale";
import { getRequestLocale } from "@/lib/request-locale";
import { psleCutoffContent } from "@/lib/psle-cutoff-content.zh-SG";
import { getSiteName, SITE_URL } from "@/lib/site";
import styles from "./guide.module.css";
import { canonicalUrl, defaultShareImages, localeAlternates } from "@/lib/seo";
import { getSiteMetadataContent } from "@/lib/site-metadata-content";

type Props={params:Promise<{slug:string}>};
export function generateStaticParams(){return guides.map(({slug})=>({slug}))}
export async function generateMetadata({params}:Props):Promise<Metadata>{const locale=await getRequestLocale();const siteName=getSiteName(locale);const guide=findGuideForLocale((await params).slug,locale);if(!guide)return{title:locale === "en-SG" ? "Guide not found" : "指南未找到",robots:{index:false}};return{title:guide.title,description:guide.description,alternates:localeAlternates(locale,`/guides/${guide.slug}`),openGraph:{ images: defaultShareImages(getSiteMetadataContent(locale).imageAlt),title:`${guide.title}｜${siteName}`,description:guide.description,url:localizedPath(locale,`/guides/${guide.slug}`),type:"article"}}}

export default async function GuidePage({params}:Props){const locale=await getRequestLocale();const siteName=getSiteName(locale);const copy=getGuidePageContent(locale);const guide=findGuideForLocale((await params).slug,locale);if(!guide)notFound();const guideURL=canonicalUrl(locale,`/guides/${guide.slug}`);const jsonLd=[{"@context":"https://schema.org","@type":"Article",headline:guide.title,description:guide.description,datePublished:"2026-07-12",dateModified:guide.updated,inLanguage:locale,mainEntityOfPage:guideURL,citation:guide.sources.length?guide.sources.map((source)=>({"@type":"CreativeWork",name:source.label,url:source.url})):undefined,author:{"@type":"Organization",name:siteName},publisher:{"@type":"Organization",name:siteName,logo:{"@type":"ImageObject",url:`${SITE_URL}/assets/brand-mark.png`}}},...(guide.faq.length?[{"@context":"https://schema.org","@type":"FAQPage",mainEntity:guide.faq.map((item)=>({"@type":"Question",name:item.question,acceptedAnswer:{"@type":"Answer",text:item.answer}}))}]:[]),{"@context":"https://schema.org","@type":"BreadcrumbList",itemListElement:[{"@type":"ListItem",position:1,name:copy.home,item:canonicalUrl(locale,"/")},{"@type":"ListItem",position:2,name:copy.directory,item:`${SITE_URL}/${locale}/#guides`},{"@type":"ListItem",position:3,name:guide.title}]}];
  if(locale === "zh-SG" && guide.slug === "p1-registration"){
    const currentYear = new Date().getFullYear();
    const [p1, windows] = await Promise.all([
      getP1Registration({fromYear: currentYear - 2, toYear: currentYear, limit: 5000}),
      getP1RegistrationWindows(currentYear),
    ]);
    return <div className="container content-page"><JsonLd data={jsonLd}/><nav className="breadcrumb"><Link href={localizedPath(locale,"/")}>{copy.home}</Link><span>›</span><span>{copy.directory}</span><span>›</span><span>{guide.title}</span></nav><P1RegistrationTopic rows={p1.data} windows={windows.data} live={windows.live}/></div>;
  }
  if(locale === "zh-SG" && guide.slug === "psle-cutoff"){
    const currentYear = new Date().getFullYear();
    const cutoffs = await getPSLECutoffs({fromYear: currentYear - 5, toYear: currentYear, limit: 5000});
    return <div className="container content-page"><JsonLd data={jsonLd}/><nav className="breadcrumb"><Link href={localizedPath(locale,"/")}>{copy.home}</Link><span>›</span><span>{copy.directory}</span><span>›</span><span>{psleCutoffContent.title}</span></nav><PSLECutoffTopic rows={cutoffs.data}/></div>;
  }
  if(locale === "zh-SG" && guide.slug === "primary-syllabus"){
    const syllabuses = await getSyllabuses({ limit: 100 });
    return <div className="container content-page"><JsonLd data={jsonLd}/><nav className="breadcrumb"><Link href={localizedPath(locale,"/")}>{copy.home}</Link><span>›</span><span>{copy.directory}</span><span>›</span><span>{guide.title}</span></nav><PrimarySyllabusTopic initialDocuments={syllabuses.data}/></div>;
  }
  return <article className="container content-page"><JsonLd data={jsonLd}/><nav className="breadcrumb"><Link href={localizedPath(locale,"/")}>{copy.home}</Link><span>›</span><span>{copy.directory}</span><span>›</span><span>{guide.title}</span></nav><header className="page-hero"><p className="eyebrow">Singapore Education Guide</p><h1>{guide.title}</h1><p>{guide.description}</p><small>{copy.updated}: {guide.updated} · {copy.editor}</small></header>{guide.slug === "p1-registration" && <P1RuleChange locale={locale}/>}<div className={styles.layout}><div><p className={styles.lead}>{guide.intro}</p>{guide.sections.map((section)=><section key={section.heading}><h2>{section.heading}</h2><p>{section.body}</p></section>)}<section><h2>{copy.faq}</h2>{guide.faq.map((item)=><details key={item.question}><summary>{item.question}</summary><p>{item.answer}</p></details>)}</section></div><aside><h2>{copy.readingTip}</h2><p>{copy.readingTipBody}</p><Link href={localizedPath(locale,"/methodology")}>{copy.methodology}</Link>{guide.sources.length>0&&<><h2>{copy.sources}</h2><ul>{guide.sources.map((source)=><li key={source.url}><a href={source.url} rel="noopener" target="_blank">{source.label}</a></li>)}</ul></>}</aside></div></article>}
