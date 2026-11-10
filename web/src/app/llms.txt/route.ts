import { getGuides } from "@/lib/guides";
import { canonicalUrl } from "@/lib/seo";
import { getSiteMetadataContent } from "@/lib/site-metadata-content";

export const dynamic = "force-static";

// llms.txt (https://llmstxt.org): a plain-markdown map of the site's most
// citable pages for AI assistants. Generated from the guide data so it stays
// in sync with what the site actually publishes.
export function GET() {
  const en = getSiteMetadataContent("en-SG");
  const zh = getSiteMetadataContent("zh-SG");
  const link = (title: string, url: string, note: string) => `- [${title}](${url}): ${note}`;

  const body = [
    `# ${en.name} (${zh.name})`,
    "",
    `> ${en.description} Content is published in English (/en-SG) and Simplified Chinese (/zh-SG). Historical admission figures are references, not admission guarantees; always confirm against the current-year MOE announcement.`,
    "",
    "## Guides (English)",
    ...getGuides("en-SG").map((guide) => link(guide.title, canonicalUrl("en-SG", `/guides/${guide.slug}`), guide.description)),
    "",
    "## 升学指南（中文）",
    ...getGuides("zh-SG").map((guide) => link(guide.title, canonicalUrl("zh-SG", `/guides/${guide.slug}`), guide.description)),
    "",
    "## School data",
    link("School directory", canonicalUrl("en-SG", "/schools"), "Every Singapore primary, secondary, JC, polytechnic and university with a public profile page: address, subjects, CCAs, P1 registration history, cut-off references and competition records."),
    link("Education pathways", canonicalUrl("en-SG", "/pathways"), "How P1, PSLE, DSA, AEIS, polytechnic and university routes connect."),
    link("School calendar", canonicalUrl("en-SG", "/calendar"), "Key dates in the Singapore school year."),
    "",
    "## About the data",
    link("Methodology", canonicalUrl("en-SG", "/methodology"), "Data sources, definitions and the limits of each metric."),
    "",
  ].join("\n");

  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
