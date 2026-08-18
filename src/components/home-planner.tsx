"use client";

import Link from "next/link";
import { ArrowRight, BookOpen, Buildings, CalendarBlank, ChartLineUp, CheckCircle, Compass, GraduationCap, MagnifyingGlass, MapPin, Notebook, Path, Scales, Sparkle, Student, Train, UsersThree } from "@phosphor-icons/react";
import { FormEvent, useState } from "react";
import type { School } from "@/lib/api";
import styles from "./home-planner.module.css";

type StageId = "primary" | "secondary" | "polytechnic" | "university";
type TaskId = "find" | "compare" | "admissions" | "path";

const stages: Array<{ id: StageId; name: string; detail: string; icon: typeof BookOpen }> = [
  { id: "primary", name: "小学阶段", detail: "P1 – P6", icon: BookOpen },
  { id: "secondary", name: "中学阶段", detail: "Sec 1 – Sec 4", icon: Buildings },
  { id: "polytechnic", name: "初级学院 / 理工学院", detail: "JC / Poly", icon: GraduationCap },
  { id: "university", name: "大学阶段", detail: "University", icon: Student },
];

const tasks: Array<{ id: TaskId; label: string; description: string; icon: typeof Compass; question: string }> = [
  { id: "find", label: "找学校", description: "发现适合的学校", icon: MagnifyingGlass, question: "我想找适合孩子阶段的学校" },
  { id: "compare", label: "比较学校", description: "对比关键差异", icon: Scales, question: "想比较 2–3 所学校，应该先看哪些差异？" },
  { id: "admissions", label: "理解报名", description: "流程与时间表", icon: Notebook, question: "2027 P1 选小学，应该先看什么？" },
  { id: "path", label: "规划下一步", description: "路径与课程选择", icon: Path, question: "从当前阶段到下一站，应该怎么规划？" },
];

const answerByTask: Record<TaskId, { title: string; intro: string; points: Array<{ title: string; description: string; icon: typeof Compass }> }> = {
  find: {
    title: "先明确阶段和通勤，再看学校特色",
    intro: "公开查询可以先帮你缩小范围；登录后再结合孩子的目标和情况做专属评估。",
    points: [
      { title: "当前阶段", description: "先选择 P1、PSLE、DSA 或专业申请场景。", icon: UsersThree },
      { title: "距离与通勤", description: "确认每天可接受的通勤范围，减少家庭负担。", icon: Train },
      { title: "学校特点", description: "再比较课程、CCA、路径和公开历史信息。", icon: Sparkle },
      { title: "下一步", description: "把候选学校放在一起比较，再决定是否保存。", icon: ArrowRight },
    ],
  },
  compare: {
    title: "先用同一口径比较，再决定是否建立规划",
    intro: "基础比较不需要登录；保存比较或查看孩子专属解释时，再建立家庭档案。",
    points: [
      { title: "适用年份", description: "先确认各项录取参考属于同一申请年份。", icon: CalendarBlank },
      { title: "关键差异", description: "比较课程、性别、地区、CCA 和学习路径。", icon: Scales },
      { title: "缺失信息", description: "暂无数据不代表没有，只表示当前没有足够记录。", icon: ChartLineUp },
      { title: "家庭决定", description: "保存目标和备选，让系统继续做个性化分析。", icon: CheckCircle },
    ],
  },
  admissions: {
    title: "先看资格、距离和历年需求，再比较课程与活动",
    intro: "报名规则和历史参考需要分开阅读，最终以当年学校与 MOE 公布为准。",
    points: [
      { title: "报名资格", description: "确认孩子身份、阶段和适用报名路径。", icon: UsersThree },
      { title: "距离与通勤", description: "优先了解住家附近和日常可持续的选择。", icon: MapPin },
      { title: "历年需求", description: "用历史参考区间理解竞争情况，不当作录取保证。", icon: ChartLineUp },
      { title: "课程与活动", description: "最后比较学校重视的课程、CCA 与发展机会。", icon: BookOpen },
    ],
  },
  path: {
    title: "先确定当前节点，再看下一站需要什么条件",
    intro: "升学路径不是单一路线；公开信息帮你看懂选项，家庭档案帮你持续跟踪差距。",
    points: [
      { title: "当前节点", description: "先确认孩子现在处在哪个教育阶段。", icon: Compass },
      { title: "进入条件", description: "查看成绩、资格、科目和兴趣等条件。", icon: CheckCircle },
      { title: "替代路径", description: "主路径受阻时，保留可执行的替代选择。", icon: Path },
      { title: "行动时间", description: "把报名、准备和复测放进同一条时间线。", icon: CalendarBlank },
    ],
  },
};

function latestReference(school: School) {
  return school.latestCutoff ? `参考 ${school.latestCutoff}` : "查看公开资料";
}

export function HomePlanner({ schoolsByStage }: { schoolsByStage: Record<string, School[]> }) {
  const [stage, setStage] = useState<StageId>("primary");
  const [task, setTask] = useState<TaskId>("admissions");
  const [question, setQuestion] = useState("2027 P1 选小学，应该先看什么？");
  const [answerVisible, setAnswerVisible] = useState(true);
  const [compareSlugs, setCompareSlugs] = useState<string[]>([]);

  const currentStage = stages.find((item) => item.id === stage) ?? stages[0];
  const currentTask = tasks.find((item) => item.id === task) ?? tasks[0];
  const answer = answerByTask[task];
  const schools = schoolsByStage[stage] ?? [];

  function selectTask(nextTask: TaskId) {
    setTask(nextTask);
    setQuestion(tasks.find((item) => item.id === nextTask)?.question ?? "");
    setAnswerVisible(true);
  }

  function selectStage(nextStage: StageId) {
    setStage(nextStage);
    setCompareSlugs([]);
  }

  function submitQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAnswerVisible(true);
  }

  function toggleCompare(slug: string) {
    setCompareSlugs((current) => current.includes(slug) ? current.filter((item) => item !== slug) : current.length < 3 ? [...current, slug] : current);
  }

  const compareHref = compareSlugs.length > 0 ? `/compare?${compareSlugs.map((slug) => `school=${encodeURIComponent(slug)}`).join("&")}` : "/compare";

  return <div className={styles.shell}>
    <section className={styles.hero} aria-labelledby="home-hero-title">
      <div className={styles.heroContent}>
        <p className={styles.kicker}><Compass size={16} weight="duotone" />新加坡学校发现与升学规划</p>
        <h1 id="home-hero-title"><span>从今天，</span><br />到孩子的下一站</h1>
        <p className={styles.heroIntro}>为新加坡家庭提供清晰的学校信息与升学规划，每一步选择，都更有把握。</p>
        <p className={styles.update}><CalendarBlank size={15} />数据更新：2026-08-17</p>
        <form className={styles.questionBar} onSubmit={submitQuestion} role="search">
          <MagnifyingGlass size={28} weight="bold" aria-hidden="true" />
          <input aria-label="想了解什么" value={question} onChange={(event) => setQuestion(event.target.value)} />
          <button type="submit">查看答案 <ArrowRight size={18} /></button>
        </form>
        <div className={styles.commonQuestions} aria-label="常见问题">
          <span>常见问题：</span>
          {tasks.slice(1).map((item) => <button type="button" key={item.id} onClick={() => selectTask(item.id)}>{item.question.replace("？", "")}</button>)}
        </div>
      </div>
    </section>

    {answerVisible && <section className={styles.answerCard} aria-live="polite">
      <div className={styles.answerHeading}><div><p className="eyebrow">公开答案 · {currentTask.label}</p><h2>{answer.title}</h2><p>{answer.intro}</p></div><Link href={`/schools?level=${stage}`} className={styles.answerLink}>开始找学校 <ArrowRight size={16} /></Link></div>
      <div className={styles.answerPoints}>{answer.points.map((point) => { const Icon = point.icon; return <article key={point.title}><Icon size={25} weight="duotone" /><div><strong>{point.title}</strong><p>{point.description}</p></div></article>; })}</div>
    </section>}

    <section className={styles.journeySection} aria-labelledby="stage-title">
      <div className={styles.journeyHeader}><h2 id="stage-title">选择孩子当前阶段</h2><span>公开查看学校，不需要登录</span></div>
      <div className={styles.journeyLine}>{stages.map((item, index) => { const Icon = item.icon; return <button type="button" key={item.id} className={stage === item.id ? styles.stageActive : styles.stage} aria-pressed={stage === item.id} onClick={() => selectStage(item.id)}><span className={styles.stageIcon}><Icon size={22} weight="duotone" /></span><strong>{item.name}</strong><small>{item.detail}</small>{index < stages.length - 1 && <i aria-hidden="true" />}</button>; })}</div>
      <div className={styles.previewLayout}>
        <section className={styles.preview} aria-labelledby="preview-title">
          <div className={styles.previewHeading}><div><p className="eyebrow">{currentStage.name} · 学校预览</p><h2 id="preview-title">公开资料，先看适合的选择</h2><p>查看学校信息、历年参考与比较入口。</p></div><Link href={`/schools?level=${stage}`}>查看所有学校 <ArrowRight size={16} /></Link></div>
          <div className={styles.previewTabs} role="tablist" aria-label="学校类型"><span className={styles.tabActive}>全部 {schools.length}</span><span>按地区</span><span>按类型</span><span>按课程</span></div>
          <div className={styles.schoolTable} role="table" aria-label="学校公开预览">
            <div className={styles.tableHeader} role="row"><span>学校</span><span>类型</span><span>位置 / 分区</span><span>课程特色</span><span>操作</span></div>
            {schools.slice(0, 3).map((school) => <div className={styles.tableRow} role="row" key={school.slug}><div><strong>{school.name}</strong><small>{school.level}</small></div><span>{school.ownershipType || "待补充"}</span><span>{school.planningArea || school.postalCode || "待补充"}</span><span>{latestReference(school)}</span><div className={styles.rowActions}><Link href={`/schools/${school.slug}`}>查看学校</Link><button type="button" className={compareSlugs.includes(school.slug) ? styles.compareActive : ""} aria-pressed={compareSlugs.includes(school.slug)} onClick={() => toggleCompare(school.slug)}>{compareSlugs.includes(school.slug) ? "已加入" : "加入比较"}</button></div></div>)}
            {!schools.length && <p className={styles.noData}>该阶段暂无可展示的公开资料，请进入学校目录继续查询。</p>}
          </div>
          <div className={styles.previewFooter}><span>数据用于教育规划，不代表录取保证。</span>{compareSlugs.length > 0 && <Link href={compareHref}>比较已选 {compareSlugs.length} 所学校 <ArrowRight size={15} /></Link>}</div>
        </section>
        <aside className={styles.profileCard} aria-labelledby="profile-card-title">
          <UsersThree size={24} weight="duotone" /><h2 id="profile-card-title">从公开信息，到量身评估</h2><p>建立家庭档案后，获得基于孩子情况的个性化建议与升学路径。</p>
          <ul><li><CheckCircle size={17} weight="fill" />基于孩子情况评估学校匹配度</li><li><CheckCircle size={17} weight="fill" />保存关注学校与比较结果</li><li><CheckCircle size={17} weight="fill" />接收重要时间节点提醒</li><li><CheckCircle size={17} weight="fill" />规划中学、JC / Poly 与大学路径</li></ul>
          <Link href="/login" className={styles.profileCta}>创建家庭档案（免费） <ArrowRight size={18} /></Link><span className={styles.profileNote}>无需信用卡，公开查询仍然免费。</span>
        </aside>
      </div>
    </section>

    <section className={styles.trustBar} aria-label="产品承诺"><div><CheckCircle size={25} weight="duotone" /><span><strong>公开查询，无需登录</strong><small>随时搜索与比较学校与路径</small></span></div><div><ChartLineUp size={25} weight="duotone" /><span><strong>信息定期更新</strong><small>政策、课程与学校信息持续更新</small></span></div><div><UsersThree size={25} weight="duotone" /><span><strong>面向新加坡家庭</strong><small>从小学到大学，全面覆盖</small></span></div></section>
  </div>;
}
