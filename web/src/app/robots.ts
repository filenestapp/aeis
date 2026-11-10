import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Crawlers that fetch pages to answer or cite in AI search results. Listing
// them explicitly keeps them allowed even if a broader rule is added later.
// NOTE: Cloudflare "Managed robots.txt" prepends its own block (it disallows
// GPTBot, ClaudeBot, Google-Extended, ...). Two contradictory groups for the
// same user agent are resolved differently by each crawler, so keep only one
// source of truth: disable the Cloudflare managed block, or drop this file's
// AI rules and let Cloudflare decide.
const aiAnswerCrawlers = [
  "OAI-SearchBot",
  "ChatGPT-User",
  "GPTBot",
  "Claude-SearchBot",
  "Claude-User",
  "ClaudeBot",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot",
  "Applebot-Extended",
  "Bingbot",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: ["/api/"] },
      { userAgent: aiAnswerCrawlers, allow: "/", disallow: ["/api/"] },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
