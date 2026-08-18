import Link from "next/link";
import { ArrowRight, BookOpen, ChartLineUp, CheckCircle, Flag, LockKey, Sparkle } from "@phosphor-icons/react/dist/ssr";
import styles from "./public-learning-center.module.css";

const learningBlocks = [
  { icon: Flag, title: "先做小诊断", body: "用一组短题确认当前知识点，不把一次作答当成长期能力结论。" },
  { icon: BookOpen, title: "再做针对性练习", body: "按科目、阶段和复习到期日安排题目，把时间花在真正需要突破的地方。" },
  { icon: ChartLineUp, title: "把证据接回规划", body: "学习结果会作为规划证据，帮助家长和学生看到瓶颈，而不是只看一个分数。" },
];

const faqs = [
  { question: "没有登录可以使用学习中心吗？", answer: "可以先查看学习方法、题库和 AI 批改的工作方式；开始诊断、保存答案和查看个人掌握度需要登录并选择学生档案。" },
  { question: "一次诊断结果会决定升学路径吗？", answer: "不会。诊断只补充一个阶段性的学习证据，系统会结合目标、历史作答和复测结果，再决定是否需要调整瓶颈计划。" },
  { question: "AI 会直接替学生做题吗？", answer: "默认先给分层提示和错因解释，不直接替学生提交答案。低置信度批改会进入复核，不会伪装成确定分数。" },
];

export function PublicLearningCenter() {
  return <div className={styles.page}>
    <div className="container">
      <nav className="breadcrumb"><Link href="/">首页</Link><span>›</span><span>学习中心</span></nav>
      <header className={styles.hero}>
        <div className={styles.heroCopy}><p className="eyebrow">PUBLIC LEARNING CENTRE</p><h1>让每次练习，都回到下一步</h1><p>公开了解诊断、练习和 AI 批改如何帮助学生突破升学瓶颈。登录后，学习证据才会和孩子的目标、学校选择与时间表连接起来。</p><div className={styles.heroActions}><Link href="/login?next=%2Flearn">开始我的学习诊断 <ArrowRight size={16} /></Link><Link href="/pathways">先看升学路径 <ArrowRight size={16} /></Link><span><Sparkle size={16} />公开了解 · 登录后开始</span></div></div>
        <aside className={styles.heroNote}><BookOpen size={31} weight="duotone" /><strong>学习中心不是题目列表</strong><small>它把“哪里不会”翻译成“下一步做什么”，再交回家庭规划。</small></aside>
      </header>

      <section className={styles.preview} aria-labelledby="learning-preview-title"><div className={styles.previewBadge}><Flag size={25} weight="duotone" /></div><div><p className="eyebrow">A SAMPLE NEXT STEP</p><h2 id="learning-preview-title">数学 · 多步骤应用题建模</h2><p>示例：8 题 · 20 分钟 · 完成后查看知识点证据与下一组练习。</p><div className={styles.progress}><span /></div><small>公开展示工作方式；不会展示任何学生成绩。</small></div><Link href="/login?next=%2Flearn">登录后开始 <ArrowRight size={16} /></Link></section>

      <section className={styles.blocks} aria-labelledby="learning-method-title"><div className={styles.sectionIntro}><p className="eyebrow">HOW IT CONNECTS</p><h2 id="learning-method-title">从薄弱点到可执行的学习动作</h2><p>公开页面先解释方法，登录后再根据学生档案生成真正属于他的题目和复习节奏。</p></div><div className={styles.blockGrid}>{learningBlocks.map(({ icon: Icon, title, body }) => <article key={title}><span><Icon size={23} weight="duotone" /></span><h3>{title}</h3><p>{body}</p></article>)}</div></section>

      <section className={styles.boundary} aria-labelledby="learning-boundary-title"><div><p className="eyebrow">PRIVATE BY DESIGN</p><h2 id="learning-boundary-title">公开能看懂，私有才会记录</h2><p>题目答案、掌握度、家庭上传试卷和 AI 批改结果属于家庭学习空间。未登录用户可以了解流程，但不会被要求在公开页面输入孩子成绩。</p></div><div className={styles.boundaryList}><span><CheckCircle size={18} />公开学习方法与 FAQ</span><span><CheckCircle size={18} />登录后保存诊断与复习</span><span><LockKey size={18} />家庭数据默认私有</span></div></section>

      <section className={styles.conversion} aria-labelledby="learning-conversion-title"><div><p className="eyebrow">NEXT STEP</p><h2 id="learning-conversion-title">想知道孩子当前的瓶颈在哪里？</h2><p>创建学生档案后，系统会把学习证据、目标学校、升学路径和时间安排放在同一个家庭空间里。</p></div><div><Link href="/login?next=%2Flearn">建立学生档案 <ArrowRight size={17} /></Link><Link href="/schools">先找学校 <ArrowRight size={17} /></Link></div></section>

      <section className={styles.faq} aria-labelledby="learning-faq-title"><div><p className="eyebrow">FAQ</p><h2 id="learning-faq-title">家长和学生常问</h2></div><div className={styles.faqList}>{faqs.map((item, index) => <details key={item.question} open={index === 0}><summary>{item.question}</summary><p>{item.answer}</p></details>)}</div></section>
    </div>
  </div>;
}
