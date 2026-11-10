import type { MetadataRoute } from "next";
import { getContentList, getSchools } from "@/lib/api";
import { guides } from "@/lib/guides";
import { SITE_URL } from "@/lib/site";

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
  const content = contentBatches.flat().flatMap((result) => result.data);
  const now = new Date();
  return [
    { url: SITE_URL, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/pathways`, lastModified: now, changeFrequency: "weekly", priority: 0.95 },
    { url: `${SITE_URL}/schools`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/knowledge`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/news`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/calendar`, lastModified: now, changeFrequency: "weekly", priority: 0.7 },
    { url: `${SITE_URL}/methodology`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    ...guides.map((guide) => ({
      url: `${SITE_URL}/guides/${guide.slug}`,
      lastModified: new Date(guide.updated),
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
    ...content.map((item) => ({
      url: `${SITE_URL}/articles/${item.id}`,
      lastModified: new Date(item.publishedAt),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    ...schools.map((school) => ({
      url: `${SITE_URL}/schools/${school.slug}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ];
}
