"use client";

import Link from "next/link";
import { BellSimpleRinging, Check, CircleNotch } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import { track } from "@/lib/analytics";
import { localizedPath } from "@/lib/locale";
import { getSchoolFollowContent } from "@/lib/school-follow-content";
import { fetchSchoolFollows, setSchoolFollow } from "@/lib/school-follows";
import styles from "./follow-school-button.module.css";

type State = "loading" | "unauthenticated" | "idle" | "following" | "working" | "error";

export function FollowSchoolButton({ slug, level, className }: Readonly<{ slug: string; level: string; className?: string }>) {
  const locale = useLocale();
  const content = getSchoolFollowContent(locale);
  const [state, setState] = useState<State>("loading");
  const [remindersEnabled, setRemindersEnabled] = useState(true);
  const remindsForP1 = level === "primary" || level === "mixed";

  useEffect(() => {
    let active = true;
    void fetchSchoolFollows().then((result) => {
      if (!active) return;
      if (result.status === "unauthenticated") setState("unauthenticated");
      else if (result.status === "error") setState("idle");
      else {
        setRemindersEnabled(result.data.remindersEnabled);
        setState(result.data.schools.some((school) => school.slug === slug) ? "following" : "idle");
      }
    });
    return () => { active = false; };
  }, [slug]);

  async function toggle(follow: boolean) {
    setState("working");
    const result = await setSchoolFollow(slug, follow);
    if (result.status === "unauthenticated") { setState("unauthenticated"); return; }
    if (result.status === "error") { setState("error"); return; }
    setRemindersEnabled(result.data.remindersEnabled);
    setState(follow ? "following" : "idle");
    if (follow) track("school_follow", { school: slug, level });
  }

  const hint = state === "following" && remindsForP1 && !remindersEnabled ? content.remindersOff : remindsForP1 ? content.primaryHint : content.otherHint;
  const signInHref = localizedPath(locale, `/login?next=${encodeURIComponent(`/schools/${slug}`)}`);

  return <div className={styles.follow}>
    {state === "unauthenticated" || state === "loading"
      ? <Link className={`${className ?? ""} ${styles.button}`} href={signInHref} onClick={() => track("sign_in_start", { from: "follow" })}><BellSimpleRinging size={18} weight="duotone" />{content.follow}</Link>
      : state === "following"
        ? <button type="button" className={`${className ?? ""} ${styles.button} ${styles.following}`} onClick={() => void toggle(false)} title={content.unfollow}><Check size={18} weight="bold" />{content.following}<span className={styles.unfollow}>· {content.unfollow}</span></button>
        : <button type="button" className={`${className ?? ""} ${styles.button}`} onClick={() => void toggle(true)} disabled={state === "working"}>{state === "working" ? <CircleNotch size={18} className={styles.spinner} /> : <BellSimpleRinging size={18} weight="duotone" />}{state === "working" ? content.working : content.follow}</button>}
    <small className={styles.hint} role={state === "error" ? "alert" : undefined}>{state === "error" ? content.error : hint}</small>
  </div>;
}
