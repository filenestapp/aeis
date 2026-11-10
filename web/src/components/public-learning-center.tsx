import Link from "next/link";
import { ArrowRight, BookOpen, ChartLineUp, CheckCircle, Flag, LockKey, Sparkle } from "@phosphor-icons/react/dist/ssr";
import type { Locale } from "@/lib/locale";
import { getPublicLearningContent } from "@/lib/public-learning-content";
import { localizedPath } from "@/lib/locale";
import styles from "./public-learning-center.module.css";

export function PublicLearningCenter({ locale }: { locale: Locale }) {
  const content = getPublicLearningContent(locale);
  const loginHref = localizedPath(locale, "/login?next=%2Flearn");
  return <div className={styles.page}>
    <div className="container">
      <nav className="breadcrumb"><Link href={localizedPath(locale, "/")}>{content.breadcrumbHome}</Link><span>›</span><span>{content.breadcrumbCurrent}</span></nav>
      <header className={styles.hero}>
        <div className={styles.heroCopy}><p className="eyebrow">{content.eyebrow}</p><h1>{content.title}</h1><p>{content.description}</p><div className={styles.heroActions}><Link href={loginHref}>{content.startDiagnostic} <ArrowRight size={16} /></Link><Link href={localizedPath(locale, "/pathways")}>{content.viewPathways} <ArrowRight size={16} /></Link><span><Sparkle size={16} />{content.publicStart}</span></div></div>
        <aside className={styles.heroNote}><BookOpen size={31} weight="duotone" /><strong>{content.heroNoteTitle}</strong><small>{content.heroNoteBody}</small></aside>
      </header>

      <section className={styles.preview} aria-labelledby="learning-preview-title"><div className={styles.previewBadge}><Flag size={25} weight="duotone" /></div><div><p className="eyebrow">{content.sampleEyebrow}</p><h2 id="learning-preview-title">{content.sampleTitle}</h2><p>{content.sampleBody}</p><div className={styles.progress}><span /></div><small>{content.sampleNote}</small></div><Link href={loginHref}>{content.startAfterSignIn} <ArrowRight size={16} /></Link></section>

      <section className={styles.blocks} aria-labelledby="learning-method-title"><div className={styles.sectionIntro}><p className="eyebrow">{content.connectionEyebrow}</p><h2 id="learning-method-title">{content.connectionTitle}</h2><p>{content.connectionBody}</p></div><div className={styles.blockGrid}>{content.learningBlocks.map(({ title, body }, index) => { const Icon = [Flag, BookOpen, ChartLineUp][index] ?? Flag; return <article key={title}><span><Icon size={23} weight="duotone" /></span><h3>{title}</h3><p>{body}</p></article>; })}</div></section>

      <section className={styles.boundary} aria-labelledby="learning-boundary-title"><div><p className="eyebrow">{content.boundaryEyebrow}</p><h2 id="learning-boundary-title">{content.boundaryTitle}</h2><p>{content.boundaryBody}</p></div><div className={styles.boundaryList}>{content.boundaryItems.map((item, index) => <span key={item}>{index === 2 ? <LockKey size={18} /> : <CheckCircle size={18} />}{item}</span>)}</div></section>

      <section className={styles.conversion} aria-labelledby="learning-conversion-title"><div><p className="eyebrow">{content.conversionEyebrow}</p><h2 id="learning-conversion-title">{content.conversionTitle}</h2><p>{content.conversionBody}</p></div><div><Link href={loginHref}>{content.createProfile} <ArrowRight size={17} /></Link><Link href={localizedPath(locale, "/schools")}>{content.findSchools} <ArrowRight size={17} /></Link></div></section>

      <section className={styles.faq} aria-labelledby="learning-faq-title"><div><p className="eyebrow">{content.faqEyebrow}</p><h2 id="learning-faq-title">{content.faqTitle}</h2></div><div className={styles.faqList}>{content.faqs.map((item, index) => <details key={item.question} open={index === 0}><summary>{item.question}</summary><p>{item.answer}</p></details>)}</div></section>
    </div>
  </div>;
}
