import type { Metadata } from "next";
import Link from "next/link";
import type { ContentDocument } from "@/lib/api";
import { getContentList } from "@/lib/api";
import styles from "./knowledge.module.css";

export const metadata: Metadata = { title: "升学知识库", description: "按孩子所处阶段组织的新加坡升学规划知识：P1、国际家庭与 AEIS、中学 DSA、Poly、JC 与大学。", alternates: { canonical: "/knowledge" } };

type Track = { id: string; stage: string; title: string; description: string; nextStep: string; dataHref: string; dataLabel: string; guideHref: string; guideLabel: string; matches: (item: ContentDocument) => boolean };
const includes = (item: ContentDocument, pattern: RegExp) => pattern.test(`${item.title} ${item.summary || ""} ${item.topics.join(" ")}`);
const tracks: Track[] = [
  { id: "p1", stage: "小学起步", title: "P1 入学规划", description: "先确认家庭身份、报名阶段与住家安排，再比较学校和历年申请情况。", nextStep: "建立适合家庭的学校短名单", dataHref: "/schools?level=primary", dataLabel: "查看小学资料", guideHref: "/guides/p1-registration", guideLabel: "阅读 P1 指南", matches: (item) => includes(item, /primary 1|\bp1\b|kindergarten|小一/i) },
  { id: "international", stage: "国际家庭", title: "AEIS 与入学安排", description: "围绕考试资格、年龄、时间线和学校分配，安排抵新前后的准备。", nextStep: "确认适用考试窗口与备选路径", dataHref: "/schools?level=primary", dataLabel: "浏览学校资料", guideHref: "/guides/aeis", guideLabel: "阅读 AEIS 指南", matches: (item) => includes(item, /aeis|s-aeis|international student/i) },
  { id: "secondary", stage: "中学阶段", title: "S1、DSA 与长期兴趣", description: "把 PSLE、DSA 项目、CCA 发展和学校适应度放进同一个选择框架。", nextStep: "同时准备 DSA 和常规入学方案", dataHref: "/schools?level=secondary", dataLabel: "比较中学资料", guideHref: "/guides/dsa", guideLabel: "阅读 DSA 指南", matches: (item) => includes(item, /secondary|\bdsa\b|posting|psle/i) },
  { id: "post-secondary", stage: "升学衔接", title: "JC、Poly、ITE 与大学", description: "从课程兴趣、录取要求、费用和下一阶段衔接一起规划。", nextStep: "先选路径，再比较课程和学校", dataHref: "/schools?level=polytechnic", dataLabel: "查看升学资料", guideHref: "/methodology", guideLabel: "了解录取指标", matches: (item) => includes(item, /post-secondary|junior college|polytechnic|university|\bite\b|tertiary/i) },
  { id: "returning", stage: "转换与返新", title: "海外返新与转学", description: "为回到新加坡就学的家庭整理学位申请、过渡和适应安排。", nextStep: "确认所处年级的安置流程", dataHref: "/schools", dataLabel: "探索学校选择", guideHref: "/guides/p1-registration", guideLabel: "查看入学说明", matches: (item) => includes(item, /returning singaporean|overseas|leave of absence|immersion/i) },
];

export default async function KnowledgePage() {
  const [first, second] = await Promise.all([getContentList("admission", { limit: 100 }), getContentList("admission", { limit: 100, offset: 100 })]);
  const documents = [...first.data, ...second.data];
  return <section className={`container ${styles.page}`}><header className={styles.hero}><p className="eyebrow">Planning library</p><h1>不是资讯流，<br />是你的升学路线图。</h1><p>从孩子现在所处的阶段开始，先找到要解决的决策，再阅读最相关的说明与数据。</p></header><nav className={styles.journey} aria-label="选择升学阶段">{tracks.slice(0, 4).map((track, index) => <a href={`#${track.id}`} key={track.id}><span>0{index + 1}</span><strong>{track.stage}</strong><small>{track.title}</small></a>)}</nav><div className={styles.tracks}>{tracks.map((track, index) => { const resources = documents.filter(track.matches).slice(0, 3); return <section className={styles.track} id={track.id} key={track.id}><div className={styles.trackIntro}><p>阶段 {index + 1} · {track.stage}</p><h2>{track.title}</h2><p>{track.description}</p><div className={styles.actions}><Link href={track.dataHref}>{track.dataLabel} →</Link><Link href={track.guideHref}>{track.guideLabel} →</Link></div></div><div className={styles.reading}><p className="eyebrow">先读这些</p><strong>{track.nextStep}</strong>{resources.length > 0 ? <ol>{resources.map((item) => <li key={item.id}><Link href={`/articles/${item.id}`}><span>{item.title}</span><small>{item.summary || item.body.slice(0, 105)}</small></Link></li>)}</ol> : <p className={styles.pending}>相关资料正在整理中。</p>}</div></section>; })}</div><aside className={styles.note}><strong>如何使用这页</strong><span>每次只从一个阶段开始：先看规则与时间线，再回到学校资料比较选择；不要把不同阶段的指标混在一起判断。</span><Link href="/methodology">查看各项数据的阅读方法 →</Link></aside></section>;
}
