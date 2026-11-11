"use client";

import Link from "next/link";
import { ArrowRight, BellSimpleRinging, Scales } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import { localizedPath } from "@/lib/locale";
import { getSchoolFollowContent } from "@/lib/school-follow-content";
import { fetchSchoolFollows, type FollowedSchool } from "@/lib/school-follows";
import styles from "./followed-school-list.module.css";

export function FollowedSchoolList() {
  const locale = useLocale();
  const content = getSchoolFollowContent(locale);
  const [state, setState] = useState<"loading" | "unauthenticated" | "ready" | "error">("loading");
  const [schools, setSchools] = useState<FollowedSchool[]>([]);

  useEffect(() => {
    let active = true;
    void fetchSchoolFollows().then((result) => {
      if (!active) return;
      if (result.status === "ok") { setSchools(result.data.schools); setState("ready"); }
      else setState(result.status);
    });
    return () => { active = false; };
  }, []);

  if (state === "loading" || state === "error") return null;
  const compare = new URLSearchParams();
  schools.slice(0, 3).forEach((school) => compare.append("school", school.slug));

  return <section className={styles.panel} aria-labelledby="followed-schools-title">
    <div className={styles.heading}>
      <BellSimpleRinging size={22} weight="duotone" />
      <div><h2 id="followed-schools-title">{content.listTitle}</h2><p>{content.listDescription}</p></div>
    </div>
    {state === "unauthenticated"
      ? <p className={styles.empty}>{content.listSignIn} · <Link href={localizedPath(locale, "/login?next=%2Fcompare")}>{content.signIn} <ArrowRight size={13} /></Link></p>
      : schools.length === 0
        ? <p className={styles.empty}>{content.listEmpty}</p>
        : <>
          <ul className={styles.list}>{schools.map((school) => <li key={school.slug}><Link href={localizedPath(locale, `/schools/${school.slug}`)}>{school.name}</Link></li>)}</ul>
          {schools.length >= 2 && <Link className={styles.compare} href={localizedPath(locale, `/compare?${compare.toString()}`)}><Scales size={16} />{content.compareFollowed}</Link>}
        </>}
  </section>;
}
