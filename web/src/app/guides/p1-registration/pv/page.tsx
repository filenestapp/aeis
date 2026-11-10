import type { Metadata } from "next";
import Link from "next/link";
import { P1ParentVolunteerPage } from "@/components/p1-parent-volunteer-page";
import { getP1ParentVolunteers } from "@/lib/api";
import { getP1ParentVolunteerContent } from "@/lib/p1-parent-volunteer-content";
import { getRequestLocale } from "@/lib/request-locale";
import { localizedPath } from "@/lib/locale";
import { localeAlternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const content = getP1ParentVolunteerContent(locale);
  return {
    title: `${content.title} | Singapore Education Navigator`,
    description: content.description,
    alternates: localeAlternates(locale, "/guides/p1-registration/pv"),
  };
}

export default async function P1ParentVolunteerRoute() {
  const locale = await getRequestLocale();
  const content = getP1ParentVolunteerContent(locale);
  const result = await getP1ParentVolunteers({ limit: 500 });
  return <div className="container content-page">
    <nav className="breadcrumb"><Link href={localizedPath(locale, "/")}>{locale === "en-SG" ? "Home" : "首页"}</Link><span>›</span><Link href={localizedPath(locale, "/guides/p1-registration")}>{locale === "en-SG" ? "P1 registration guide" : "P1 入学专题"}</Link><span>›</span><span>{content.title}</span></nav>
    <P1ParentVolunteerPage rows={result.data} />
  </div>;
}
