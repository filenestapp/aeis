import type { MetadataRoute } from "next";
import { getContentList, getSchools } from "@/lib/api";
import { guides } from "@/lib/guides";
import { supportedLocales } from "@/lib/locale";
import { canonicalUrl } from "@/lib/seo";

type Entry = MetadataRoute.Sitemap[number];
type Page = { path: string; lastModified?: Date; changeFrequency: Entry["changeFrequency"]; priority: number };

// One entry per locale, each pointing at its canonical (locale-prefixed) URL
// with hreflang alternates. lastModified is only emitted when we know the real
// date: a value that changes on every request teaches crawlers to ignore it.
function localized(page: Page): MetadataRoute.Sitemap {
  const languages = Object.fromEntries(supportedLocales.map((locale) => [locale, canonicalUrl(locale, page.path)]));
  return supportedLocales.map((locale) => ({
    url: canonicalUrl(locale, page.path),
    ...(page.lastModified ? { lastModified: page.lastModified } : {}),
    changeFrequency: page.changeFrequency,
    priority: page.priority,
    alternates: { languages },
  }));
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [schoolBatches, contentBatches] = await Promise.all([
    Promise.all(
      ["primary", "secondary", "jc", "polytechnic", "university", "mixed"].flatMap((level) =>
        [0, 100, 200].map((offset) => getSchools({ level, limit: 100, offset })),
      ),
    ),
    Promise.all(
      (["admission", "news"] as const).flatMap((kind) =>
        Array.from({ length: 12 }, (_, page) => getContentList(kind, { limit: 100, offset: page * 100 })),
      ),
    ),
  ]);
  const schools = Array.from(new Map(schoolBatches.flat().map((school) => [school.slug, school])).values());
  const content = Array.from(new Map(contentBatches.flat().flatMap((result) => result.data).map((item) => [item.id, item])).values());
  const pages: Page[] = [
    { path: "/", changeFrequency: "weekly", priority: 1 },
    { path: "/pathways", changeFrequency: "weekly", priority: 0.95 },
    { path: "/schools", changeFrequency: "daily", priority: 0.9 },
    { path: "/knowledge", changeFrequency: "daily", priority: 0.8 },
    { path: "/news", changeFrequency: "daily", priority: 0.8 },
    { path: "/calendar", changeFrequency: "weekly", priority: 0.7 },
    { path: "/methodology", changeFrequency: "monthly", priority: 0.6 },
    ...guides.map((guide) => ({ path: `/guides/${guide.slug}`, lastModified: new Date(guide.updated), changeFrequency: "monthly" as const, priority: 0.8 })),
    { path: "/guides/p1-registration/pv", changeFrequency: "monthly", priority: 0.6 },
    ...content.map((item) => ({ path: `/articles/${item.id}`, lastModified: new Date(item.publishedAt), changeFrequency: "monthly" as const, priority: 0.6 })),
    ...schools.map((school) => ({ path: `/schools/${school.slug}`, changeFrequency: "weekly" as const, priority: 0.7 })),
  ];
  return pages.flatMap(localized);
}
