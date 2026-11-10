import Link from "next/link";
import { getNotFoundContent } from "@/lib/not-found-content";
import { getRequestLocale } from "@/lib/request-locale";
import { localizedPath } from "@/lib/locale";

export default async function NotFound() {
  const locale = await getRequestLocale();
  const content = getNotFoundContent(locale);
  return <div className="container content-page"><header className="page-hero"><p className="eyebrow">404</p><h1>{content.title}</h1><p>{content.body}</p></header><Link className="header-cta" href={localizedPath(locale, "/schools")}>{content.action}</Link></div>;
}
