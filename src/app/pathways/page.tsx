import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CalendarBlank, Compass, GraduationCap, MapTrifold, Scales, Sparkle } from "@phosphor-icons/react/dist/ssr";
import { JsonLd } from "@/components/json-ld";
import { PublicPathwayExplorer } from "@/components/public-pathway-explorer";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import styles from "./pathways.module.css";

export const metadata: Metadata = {
  title: "升学路径｜从小学到大学的公开规划指南",
  description: "按当前阶段查看新加坡小学、中学、JC、Poly、ITE、大学和 AEIS 的升学路径、关键条件、替代方案与下一步行动。无需登录即可开始。",
  alternates: { canonical: "/pathways" },
  openGraph: { type: "website", url: "/pathways", title: `升学路径｜${SITE_NAME}`, description: "公开理解新加坡不同学段的升学路径与下一步行动。", images: [{ url: "/assets/pathway-family.png", width: 480, height: 320, alt: "家庭查看升学路径" }] },
};

const stages = [
  { key: "primary", label: "小学 / P6", title: "从 P6 到中学", description: "理解 Posting Group、Full SBB、IP、DSA-Sec 和学校选择之间的关系。" },
  { key: "secondary", label: "中学", title: "从中学到下一站", description: "把科目组合、CCA、DSA、O-Level / N-Level 和后中学出口放在同一张图里。" },
  { key: "postsecondary", label: "JC / Poly / ITE", title: "从后中学到专业方向", description: "比较 A-Level、文凭、Higher Nitec 等路径，以及大学、就业和转轨出口。" },
  { key: "tertiary", label: "大学 / 职业", title: "从专业到下一步", description: "查看大学专业、费用、升学深造和就业准备之间的连接。" },
  { key: "international", label: "国际学生 / AEIS", title: "从国际入学开始规划", description: "先理解 AEIS、学段衔接、英语与数学准备，再决定学校和后续路径。" },
] as const;

const structuredData = [
  { "@context": "https://schema.org", "@type": "WebPage", name: "新加坡升学路径", description: metadata.description, url: `${SITE_URL}/pathways`, inLanguage: "zh-SG", isPartOf: { "@type": "WebSite", name: SITE_NAME, url: SITE_URL } },
  { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "首页", item: SITE_URL }, { "@type": "ListItem", position: 2, name: "升学路径", item: `${SITE_URL}/pathways` }] },
  { "@context": "https://schema.org", "@type": "ItemList", name: "新加坡教育阶段升学路径", numberOfItems: stages.length, itemListElement: stages.map((stage, index) => ({ "@type": "ListItem", position: index + 1, name: stage.title, description: stage.description, url: `${SITE_URL}/pathways?stage=${stage.key}` })) },
  { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: [
    { "@type": "Question", name: "历史截分点可以直接当成录取概率吗？", acceptedAnswer: { "@type": "Answer", text: "不可以。历史截分点只能帮助理解过去批次的竞争区间，不能代表当年录取概率或录取保证。" } },
    { "@type": "Question", name: "没有学生档案也可以查看升学路径吗？", acceptedAnswer: { "@type": "Answer", text: "可以。公开路径、学校资料、基础比较和时间安排无需登录；登录后才会结合孩子的成绩、目标和通勤条件做个性化分析。" } },
    { "@type": "Question", name: "外国学生应该先看哪一条路径？", acceptedAnswer: { "@type": "Answer", text: "通常先确认目标学段和 AEIS 或其他入学要求，再比较学校、准备科目和安排时间表；具体资格以当年官方规则为准。" } },
  ] },
];

export default async function PathwaysPage({ searchParams }: { searchParams: Promise<{ stage?: string }> }) {
  const requestedStage = (await searchParams).stage;
  const initialStage = stages.some((stage) => stage.key === requestedStage) ? requestedStage! : "primary";
  return <div className={styles.page}>
    <JsonLd data={structuredData} />
    <div className="container">
      <nav className="breadcrumb"><Link href="/">首页</Link><span>›</span><span>升学路径</span></nav>
      <header className={styles.hero}>
        <div className={styles.heroCopy}><p className="eyebrow">PUBLIC PATHWAY EXPLORER</p><h1>先看清下一站，再决定怎么走</h1><p>从当前阶段、目标出口和关键条件开始。公开查看路径结构、替代方案与近期行动；需要结合孩子的成绩和目标时，再建立家庭档案。</p><div className={styles.heroActions}><Link href="/schools">找学校 <ArrowRight size={16} /></Link><Link href="/calendar">看重要日期 <CalendarBlank size={16} /></Link><span><Sparkle size={16} />公开查看 · 无需登录</span></div></div>
        <div className={styles.heroNote}><Compass size={31} weight="duotone" /><strong>路径不是单选题</strong><small>每一阶段都保留主路径、替代路径和需要补证据的地方。</small></div>
      </header>

    </div>

    <PublicPathwayExplorer initialStage={initialStage} />

    <div className="container">
      <section className={styles.stageDirectory} aria-labelledby="stage-directory-title"><div><p className="eyebrow">STAGE DIRECTORY</p><h2 id="stage-directory-title">其他阶段也可以从这里开始</h2><p>如果你正在为下一位家庭成员或不同学段做准备，可以直接打开对应的公开路径。</p></div><div className={styles.stageDirectoryGrid}>{stages.map((stage) => <Link href={`/pathways?stage=${stage.key}`} key={stage.key}><span>{stage.label}</span><strong>{stage.title}</strong><small>{stage.description}</small><ArrowRight size={15} /></Link>)}</div></section>
      <section className={styles.seoGuide} aria-labelledby="pathway-guide-title"><div><p className="eyebrow">FOR FAMILIES AND STUDENTS</p><h2 id="pathway-guide-title">怎么使用这张路径图？</h2></div><div className={styles.guideGrid}><article><MapTrifold size={23} weight="duotone" /><h3>先确认节点</h3><p>先确认当前学段、目标学段和关键时间，不要从某一所学校的名字直接倒推整条路径。</p></article><article><Scales size={23} weight="duotone" /><h3>再比较选择</h3><p>把课程、学校环境、历年参考、通勤和孩子的投入放在一起看，避免只看单一数字。</p></article><article><GraduationCap size={23} weight="duotone" /><h3>最后建立档案</h3><p>登录后保存目标和候选学校，系统才会进一步识别瓶颈、补证据并生成可执行计划。</p></article></div></section>
      <section className={styles.conversionCard}><div><p className="eyebrow">NEXT STEP</p><h2>想知道哪条路对你的孩子更可行？</h2><p>公开路径负责解释结构；学生档案负责补充当前成绩、兴趣、通勤和家庭目标。</p></div><div className={styles.conversionActions}><Link href="/login">建立学生档案 <ArrowRight size={17} /></Link><Link href="/compare">先比较学校 <Scales size={17} /></Link></div></section>
      <section className={styles.faq} aria-labelledby="pathway-faq-title"><div><p className="eyebrow">FAQ</p><h2 id="pathway-faq-title">家长和学生常问</h2></div><div className={styles.faqList}><details open><summary>历史截分点可以直接当成录取概率吗？</summary><p>不可以。历史截分点只能帮助理解过去批次的竞争区间，不能代表当年录取概率或录取保证。</p></details><details><summary>没有学生档案也可以查看升学路径吗？</summary><p>可以。公开路径、学校资料、基础比较和时间安排无需登录；登录后才会结合孩子的成绩、目标和通勤条件做个性化分析。</p></details><details><summary>外国学生应该先看哪一条路径？</summary><p>通常先确认目标学段和 AEIS 或其他入学要求，再比较学校、准备科目和安排时间表；具体资格以当年规则为准。</p></details></div></section>
    </div>
  </div>;
}
