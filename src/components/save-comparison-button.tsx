"use client";

import Link from "next/link";
import { BookmarkSimple, Check, CircleNotch } from "@phosphor-icons/react";
import { useState } from "react";
import { useLocale } from "@/components/locale-provider";
import { getComparisonContent } from "@/lib/comparison-content";
import { createIdempotencyKey } from "@/lib/idempotency-key";
import { localizedPath } from "@/lib/locale";
import styles from "./save-comparison-button.module.css";

export function SaveComparisonButton({ schoolSlugs }: Readonly<{ schoolSlugs: string[] }>) {
  const locale = useLocale();
  const content = getComparisonContent(locale);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "unauthenticated" | "error">("idle");

  async function save() {
    if (state === "saving" || state === "saved") return;
    setState("saving");
    try {
      const studentsResponse = await fetch("/api/students", { cache: "no-store" });
      if (studentsResponse.status === 401) {
        setState("unauthenticated");
        return;
      }
      const studentsPayload = await studentsResponse.json() as { data?: { currentStudentId?: string } };
      const studentId = studentsPayload.data?.currentStudentId;
      const response = await fetch("/api/comparisons", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": createIdempotencyKey("comparison-save") },
        body: JSON.stringify({ title: content.familyTitle, schoolSlugs, ...(studentId ? { studentId } : {}) }),
      });
      if (response.status === 401) {
        setState("unauthenticated");
        return;
      }
      if (!response.ok) throw new Error("comparison save failed");
      setState("saved");
    } catch {
      setState("error");
    }
  }

  if (state === "unauthenticated") return <Link className={styles.signIn} href={localizedPath(locale, "/login")}>{content.signIn}</Link>;
  if (state === "saved") return <span className={styles.saved}><Check size={16} weight="bold" />{content.saved}</span>;
  return <div className={styles.action}><button type="button" onClick={() => void save()} disabled={state === "saving"}><span>{state === "saving" ? <CircleNotch size={16} className={styles.spinner} /> : <BookmarkSimple size={16} />}</span>{state === "saving" ? content.saving : content.save}</button>{state === "error" && <small role="alert">{content.error}</small>}</div>;
}
