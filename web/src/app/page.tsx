import type { Metadata } from "next";
import { HomePlanner } from "@/components/home-planner";
import { JsonLd } from "@/components/json-ld";
import { getSchoolList } from "@/lib/api";
import { getHomePlannerContent } from "@/lib/home-planner-content";
import { getRequestLocale } from "@/lib/request-locale";
import { localeAlternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const content = getHomePlannerContent(locale);
  return {
    title: content.metadata.title,
    description: content.metadata.description,
    alternates: localeAlternates(locale, "/"),
  };
}

export default async function Home() {
  const locale = await getRequestLocale();
  const content = getHomePlannerContent(locale);
  const [primary, secondary, polytechnic, university] = await Promise.all([
    getSchoolList({ level: "primary", limit: 3 }),
    getSchoolList({ level: "secondary", limit: 3 }),
    getSchoolList({ level: "polytechnic", limit: 3 }),
    getSchoolList({ level: "university", limit: 3 }),
  ]);
  const faq = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: content.information.faq.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };

  return <>
    <JsonLd data={faq} />
    <HomePlanner schoolsByStage={{ primary: primary.data, secondary: secondary.data, polytechnic: polytechnic.data, university: university.data }} schoolTotalsByStage={{ primary: primary.meta.total, secondary: secondary.meta.total, polytechnic: polytechnic.meta.total, university: university.meta.total }} dataUpdatedAt={secondary.meta.dataUpdatedAt ?? undefined} />
    <section className="container" style={{ paddingTop: 58 }}>
      <p className="eyebrow">{content.information.eyebrow}</p>
      <h2 className="section-title">{content.information.title}</h2>
      <p className="muted" style={{ maxWidth: 820, lineHeight: 1.85 }}>{content.information.description}</p>
      <section aria-labelledby="home-faq" style={{ paddingBlock: 42 }}>
        <p className="eyebrow">{content.information.faqEyebrow}</p>
        <h2 id="home-faq" className="section-title">{content.information.faqTitle}</h2>
        {content.information.faq.map((item) => <details key={item.question} style={{ maxWidth: 860 }}><summary>{item.question}</summary><p>{item.answer}</p></details>)}
      </section>
    </section>
  </>;
}
