"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { P1ParentVolunteer } from "@/lib/api";
import { useLocale } from "@/components/locale-provider";
import { getP1ParentVolunteerContent } from "@/lib/p1-parent-volunteer-content";
import { localizedPath } from "@/lib/locale";
import styles from "./p1-parent-volunteer-page.module.css";

export function P1ParentVolunteerPage({ rows }: { rows: P1ParentVolunteer[] }) {
  const locale = useLocale();
  const content = getP1ParentVolunteerContent(locale);
  const [query, setQuery] = useState("");
  const [area, setArea] = useState("all");
  const areas = useMemo(() => [...new Set(rows.map((row) => row.area))].sort((left, right) => left.localeCompare(right)), [rows]);
  const visibleRows = rows.filter((row) => {
    const normalizedQuery = query.trim().toLowerCase();
    const matchesQuery = !normalizedQuery || `${row.schoolName} ${row.area} ${row.details}`.toLowerCase().includes(normalizedQuery);
    return matchesQuery && (area === "all" || row.area === area);
  });

  return <main className={styles.page}>
    <header className={styles.hero}>
      <div className={styles.heroCopy}>
        <Link className={styles.backLink} href={localizedPath(locale, "/guides/p1-registration")}>← {content.backLabel}</Link>
        <p className="eyebrow">{content.eyebrow}</p>
        <h1>{content.title}</h1>
        <p>{content.description}</p>
      </div>
      <div className={styles.statCard}>
        <span>{content.totalLabel}</span>
        <strong>{content.totalValue(rows.length)}</strong>
        <small>{content.filteredCount(visibleRows.length)}</small>
      </div>
    </header>

    <section className={styles.panel}>
      <div className={styles.filters}>
        <label>{content.searchLabel}<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={content.searchPlaceholder} /></label>
        <label>{content.areaLabel}<select value={area} onChange={(event) => setArea(event.target.value)}><option value="all">{content.allAreas}</option>{areas.map((item) => <option value={item} key={item}>{item}</option>)}</select></label>
        <span>{content.rowCount(visibleRows.length)}</span>
      </div>

      <div className={styles.tableWrap}>
        <table>
          <thead><tr><th>{content.schoolLabel}</th><th>{content.areaLabel}</th><th>{content.hoursLabel}</th><th>{content.detailsLabel}</th></tr></thead>
          <tbody>{visibleRows.map((row) => <tr key={row.schoolId}>
            <td><Link href={localizedPath(locale, `/schools/${row.schoolSlug}`)}>{row.schoolName}</Link></td>
            <td>{row.area}</td>
            <td>{row.serviceHours ? content.hoursValue(row.serviceHours) : content.noHours}</td>
            <td>{row.details}</td>
          </tr>)}</tbody>
        </table>
        {!visibleRows.length && <p className={styles.empty}>{content.noData}</p>}
      </div>
      <p className={styles.note}>{content.note}</p>
    </section>
  </main>;
}
