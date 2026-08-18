import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CalendarBlank, Check, Sparkle } from "@phosphor-icons/react/dist/ssr";
import { JsonLd } from "@/components/json-ld";
import { PublicAcademicTimeline } from "@/components/public-academic-timeline";
import { getCalendar } from "@/lib/api";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import styles from "./calendar.module.css";

export const metadata: Metadata = {
  title: "学年日历｜新加坡学校与升学重要日期",
  description: "查看新加坡小学、中学、JC、Poly、ITE 的学校学期、假期、全国考试、P1 报名和其他升学相关日期。无需登录即可按阶段和类别筛选。",
  alternates: { canonical: "/calendar" },
  openGraph: { title: `学年日历｜${SITE_NAME}`, description: "把官方节点、学校安排和家庭行动放进同一条公开时间线。", url: "/calendar" },
};

type Props = { searchParams: Promise<{ year?: string }> };

export default async function CalendarPage({ searchParams }: Props) {
  const requested = Number((await searchParams).year);
  const year = Number.isInteger(requested) && requested >= 2020 && requested <= 2030 ? requested : new Date().getFullYear();
  const events = await getCalendar(year);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const structuredData = [
    { "@context": "https://schema.org", "@type": "WebPage", name: "新加坡学年日历", description: metadata.description, url: `${SITE_URL}/calendar`, inLanguage: "zh-SG", isPartOf: { "@type": "WebSite", name: SITE_NAME, url: SITE_URL } },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "首页", item: SITE_URL }, { "@type": "ListItem", position: 2, name: "学年日历", item: `${SITE_URL}/calendar` }] },
    { "@context": "https://schema.org", "@type": "ItemList", name: `${year} 年学校与升学日期`, numberOfItems: events.length, itemListElement: events.slice(0, 50).map((event, index) => ({ "@type": "ListItem", position: index + 1, name: event.title, item: `${SITE_URL}/calendar?year=${year}#event-${event.id}` })) },
  ];

  return <div className={styles.page}>
    <JsonLd data={structuredData} />
    <div className="container">
      <nav className="breadcrumb"><Link href="/">首页</Link><span>›</span><span>学年日历</span></nav>
      <header className={styles.hero}>
        <div><p className="eyebrow">PUBLIC ACADEMIC CALENDAR</p><h1>重要日期，不再靠家长自己拼</h1><p>官方节点、学校安排和家庭下一步，按新加坡时间集中查看。先公开了解日期，再决定要不要登录保存提醒。</p><div className={styles.heroActions}><Link href="/pathways">先看升学路径 <ArrowRight size={16} /></Link><Link href="/schools">找学校 <ArrowRight size={16} /></Link><span><Sparkle size={16} />公开查看 · 无需登录</span></div></div>
        <aside className={styles.heroNote}><CalendarBlank size={29} weight="duotone" /><strong>{events.length} 个 {year} 年节点</strong><small>支持阶段、类别、月视图和列表视图筛选。</small></aside>
      </header>
    </div>
    <div className="container"><PublicAcademicTimeline events={events} year={year} today={today} /></div>
    <div className="container"><section className={styles.trustStrip}><Check size={20} weight="bold" /><div><strong>公开日期用于安排，不代表规则永远不变</strong><span>当官方日期更新时，先核对变化，再把家庭计划重新排进时间表。</span></div><Link href={`/login?next=${encodeURIComponent(`/calendar?year=${year}`)}`}>登录保存提醒 <ArrowRight size={15} /></Link></section></div>
  </div>;
}
