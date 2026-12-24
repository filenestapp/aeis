import Link from "next/link";
import { localizedPath, type Locale } from "@/lib/locale";
import { getP1RuleChangeContent } from "@/lib/p1-rule-change";
import { isTwoTrackSchool, twoTrackSchools } from "@/lib/p1-rule-change-facts";
import styles from "./p1-rule-change.module.css";

/** Guide section explaining MOE's P1 rules from the 2027 registration exercise. */
export function P1RuleChange({ locale }: Readonly<{ locale: Locale }>) {
  const content = getP1RuleChangeContent(locale);
  return <section id="rules-2027" className={styles.section} aria-labelledby="rules-2027-title">
    <header>
      <p className="eyebrow">{content.eyebrow}</p>
      <h2 id="rules-2027-title">{content.title}</h2>
      <p>{content.intro}</p>
      <p className={styles.applies}>{content.appliesTo}</p>
    </header>
    <div className={styles.tableWrap} role="region" aria-label={content.comparisonCaption} tabIndex={0}><table>
      <caption>{content.comparisonCaption}</caption>
      <thead><tr>{content.comparisonHead.map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>{content.comparisonRows.map(([item, before, after]) => <tr key={item}><th scope="row">{item}</th><td data-label={content.comparisonHead[1]}>{before}</td><td data-label={content.comparisonHead[2]}>{after}</td></tr>)}</tbody>
    </table></div>
    <div className={styles.columns}>
      <div>
        <h3>{content.twoTrackTitle}</h3>
        <p>{content.twoTrackIntro}</p>
        <ul>{content.twoTrackSteps.map((step) => <li key={step}>{step}</li>)}</ul>
        <h3>{content.exampleTitle}</h3>
        <p>{content.example}</p>
      </div>
      <div className={styles.schools}>
        <h3>{content.schoolListTitle}</h3>
        <ul>{twoTrackSchools.map((name) => <li key={name}><Link href={localizedPath(locale, `/schools?q=${encodeURIComponent(name)}`)}>{name}</Link></li>)}</ul>
        <p>{content.schoolListNote}</p>
      </div>
    </div>
    <div>
      <h3>{content.readingTitle}</h3>
      <ul>{content.reading.map((item) => <li key={item}>{item}</li>)}</ul>
    </div>
    <footer>
      <h3>{content.sourcesTitle}</h3>
      <ul>{content.sources.map((source) => <li key={source.url}><a href={source.url} target="_blank" rel="noopener">{source.label}</a></li>)}</ul>
      <small>{content.checked}</small>
    </footer>
  </section>;
}

/** Shown beside a primary school's past P1 data. */
export function P1RuleChangeNote({ locale, schoolName }: Readonly<{ locale: Locale; schoolName: string }>) {
  const note = getP1RuleChangeContent(locale).schoolNote;
  return <aside className={styles.note}>
    <strong>{note.title}</strong>
    <p>{isTwoTrackSchool(schoolName) ? note.twoTrack : note.allSchools} <Link href={localizedPath(locale, "/guides/p1-registration#rules-2027")}>{note.link}</Link></p>
  </aside>;
}
