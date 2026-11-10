"use client";

import Link from "next/link";
import { ArrowRight, BookmarkSimple, CircleNotch, Trash } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import { getComparisonContent } from "@/lib/comparison-content";
import { localizedPath, type Locale } from "@/lib/locale";
import styles from "./saved-comparison-list.module.css";

type SavedComparison = {
  id: string;
  title: string;
  schoolSlugs: string[];
  studentId?: string;
  createdAt: string;
  updatedAt: string;
};

type State = "loading" | "unauthenticated" | "ready" | "error";

function comparisonHref(locale: Locale, slugs: string[]) {
  const query = new URLSearchParams();
  slugs.forEach((slug) => query.append("school", slug));
  return localizedPath(locale, `/compare?${query.toString()}`);
}

export function SavedComparisonList() {
  const locale = useLocale();
  const content = getComparisonContent(locale);
  const [state, setState] = useState<State>("loading");
  const [items, setItems] = useState<SavedComparison[]>([]);
  const [deleting, setDeleting] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    fetch("/api/comparisons", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          if (mounted) setState("unauthenticated");
          return;
        }
        if (!response.ok) throw new Error("saved comparisons unavailable");
        const payload = await response.json() as { data?: SavedComparison[] };
        if (!mounted) return;
        setItems(Array.isArray(payload.data) ? payload.data : []);
        setState("ready");
      })
      .catch(() => { if (mounted) setState("error"); });
    return () => { mounted = false; };
  }, []);

  async function remove(id: string) {
    if (deleting) return;
    setDeleting(id);
    try {
      const response = await fetch(`/api/comparisons/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!response.ok) throw new Error("delete failed");
      setItems((current) => current.filter((item) => item.id !== id));
    } catch {
      setState("error");
    } finally {
      setDeleting(null);
    }
  }

  if (state === "loading") return <section className={styles.card} aria-label={content.savedTitle}><div className={styles.loading}><CircleNotch size={17} className={styles.spinner} />{content.savedLoading}</div></section>;
  if (state === "unauthenticated") return <section className={styles.card} aria-label={content.savedTitle}><div className={styles.private}><BookmarkSimple size={22} weight="duotone" /><div><p className="eyebrow">{content.savedEyebrow}</p><h2>{content.savedTitle}</h2><p>{content.savedIntro}</p></div><Link href={localizedPath(locale, "/login")} className={styles.action}>{content.signIn}<ArrowRight size={15} /></Link></div></section>;
  if (state === "error") return <section className={styles.card} aria-label={content.savedTitle}><div className={styles.error}>{content.savedError}</div></section>;

  return <section className={styles.card} aria-labelledby="saved-comparisons-title">
    <div className={styles.heading}><div><p className="eyebrow">{content.savedEyebrow}</p><h2 id="saved-comparisons-title">{content.savedTitle}</h2><p>{content.savedIntro}</p></div><BookmarkSimple size={24} weight="duotone" /></div>
    {items.length === 0 ? <p className={styles.empty}>{content.savedEmpty}</p> : <ul className={styles.list}>{items.map((item) => <li key={item.id}><div><strong>{item.title}</strong><span>{item.schoolSlugs.length} {content.savedCount}</span></div><div className={styles.itemActions}><Link href={comparisonHref(locale, item.schoolSlugs)}>{content.savedOpen}<ArrowRight size={14} /></Link><button type="button" onClick={() => void remove(item.id)} disabled={deleting === item.id} aria-label={`${content.savedDelete} ${item.title}`}>{deleting === item.id ? <CircleNotch size={15} className={styles.spinner} /> : <Trash size={15} />}{deleting === item.id ? content.savedDeleting : content.savedDelete}</button></div></li>)}</ul>}
  </section>;
}
