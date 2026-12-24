import { Fragment } from "react";
import { getLegalContent, type LegalDocumentKind } from "@/lib/legal-content";
import { legalFactKeys, legalFactLabels, legalFacts, type LegalFactKey, type LegalFacts } from "@/lib/legal-facts";
import { LEGAL_DOCUMENT_VERSION } from "@/lib/legal-policy";
import type { Locale } from "@/lib/locale";
import styles from "./legal-document.module.css";

function isFactKey(value: string): value is LegalFactKey {
  return (legalFactKeys as readonly string[]).includes(value);
}

function Text({ text, locale, facts }: Readonly<{ text: string; locale: Locale; facts: LegalFacts }>) {
  // Splitting on a capturing group puts each fact key at an odd index.
  return text.split(/\{\{(\w+)\}\}/).map((part, index) => {
    if (index % 2 === 0) return <Fragment key={index}>{part}</Fragment>;
    if (!isFactKey(part)) throw new Error(`Unknown legal fact: ${part}`);
    return facts[part][locale] || <mark key={index} className={styles.unconfirmed}>[{getLegalContent(locale).unconfirmed}: {legalFactLabels[part][locale]}]</mark>;
  });
}

export function LegalDocument({ kind, locale, draft, facts = legalFacts }: Readonly<{ kind: LegalDocumentKind; locale: Locale; draft: boolean; facts?: LegalFacts }>) {
  const content = getLegalContent(locale);
  const document = content[kind];
  return <article className="container content-page">
    {draft && <aside className={styles.draft} role="note"><strong>{content.draftTitle}</strong><p>{content.draftBody}</p></aside>}
    <header className="page-hero"><h1>{document.title}</h1><p>{document.summary}</p><small>{content.version}: <time dateTime={LEGAL_DOCUMENT_VERSION}>{LEGAL_DOCUMENT_VERSION}</time></small></header>
    <div className={styles.layout}>
      <nav className={styles.contents} aria-label={content.contents}><strong>{content.contents}</strong><ol>{document.sections.map((section) => <li key={section.id}><a href={`#${section.id}`}>{section.title}</a></li>)}</ol></nav>
      <div className={styles.body}>{document.sections.map((section) => <section id={section.id} key={section.id}>
        <h2>{section.title}</h2>
        {section.blocks.map((block, index) => typeof block === "string"
          ? <p key={index}><Text text={block} locale={locale} facts={facts} /></p>
          : <ul key={index}>{block.map((item) => <li key={item}><Text text={item} locale={locale} facts={facts} /></li>)}</ul>)}
      </section>)}</div>
    </div>
  </article>;
}
