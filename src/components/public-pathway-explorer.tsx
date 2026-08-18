"use client";

import Link from "next/link";
import { ArrowRight, CalendarBlank, CheckCircle, Circle, Flag, GraduationCap, Notebook, Scales, Sparkle, Star, Target } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import styles from "./public-pathway-explorer.module.css";

type StageKey = "primary" | "secondary" | "postsecondary" | "tertiary" | "international";
type Pathway = { title: string; label: string; summary: string; conditions: string[]; outputs: string[]; href: string; action: string; tone: "main" | "alternative" | "challenge" };
type Stage = { label: string; title: string; current: string; target: string; description: string; checkpoints: string[]; pathways: Pathway[] };

const stageOrder: StageKey[] = ["primary", "secondary", "postsecondary", "tertiary", "international"];
const stages: Record<StageKey, Stage> = {
  primary: {
    label: "小学 / P6", title: "从 P6 到中学", current: "P6 · PSLE", target: "中学入口", description: "把 PSLE、Posting Group、Full SBB、IP 和学校选择放在同一张图里。", checkpoints: ["确认 PSLE 科目与整体结果", "理解 Posting Group / Full SBB 的选择范围", "比较学校课程、通勤和入学安排"],
    pathways: [
      { title: "Posting Group → Full SBB", label: "主路径", summary: "先按 PSLE 结果进入中学，再根据科目表现选择不同科目水平组合。", conditions: ["PSLE 结果与对应分组要求", "中一科目与学校安排", "学校选择和报名时间"], outputs: ["中学", "JC / Poly / ITE"], href: "/schools?level=secondary", action: "找中学", tone: "main" },
      { title: "IP 六年课程", label: "挑战路径", summary: "适合希望减少中途统一考试、直接衔接 JC 或海外大学方向的家庭进一步研究。", conditions: ["学校 IP 入学要求", "六年课程承诺", "课程节奏与孩子学习方式"], outputs: ["JC", "海外 / 本地大学"], href: "/schools?level=secondary", action: "查看中学 IP", tone: "challenge" },
      { title: "DSA-Sec / 特殊项目", label: "替代入口", summary: "用体育、艺术、领导力或其他特长申请学校；学业和特长证据都需要提前准备。", conditions: ["学校项目与申请窗口", "可验证的特长证据", "入选后的持续投入"], outputs: ["中学", "特色课程与 CCA"], href: "/guides/dsa", action: "了解 DSA", tone: "alternative" },
    ],
  },
  secondary: {
    label: "中学", title: "从中学到下一站", current: "中学 · 科目与 CCA", target: "后中学出口", description: "把科目组合、CCA、DSA、O-Level / N-Level 与后中学选择连起来。", checkpoints: ["确认科目水平和学习证据", "了解 DSA、CCA 与学校项目窗口", "比较 JC、Poly、ITE 和其他认可出口"],
    pathways: [
      { title: "O-Level → JC", label: "学术路径", summary: "以科目成绩和课程组合为基础，进入 JC 并准备 A-Level 与大学申请。", conditions: ["L1R5 / 课程要求", "科目组合与先修要求", "JC 报名与截止时间"], outputs: ["JC", "本地 / 海外大学"], href: "/schools?level=jc", action: "找 JC", tone: "main" },
      { title: "O-Level → Polytechnic", label: "应用路径", summary: "以文凭课程连接专业学习、实习、就业或后续大学申请。", conditions: ["课程先修科目", "ELR2B2 或对应入学要求", "专业兴趣与实习方向"], outputs: ["Poly 文凭", "大学 / 就业"], href: "/schools?level=polytechnic", action: "找 Poly", tone: "alternative" },
      { title: "DSA / 特色项目", label: "补充路径", summary: "把特长、作品集、竞赛和长期投入变成可核对的申请证据。", conditions: ["项目的申请窗口", "作品集或竞赛记录", "学业要求仍需满足"], outputs: ["中学项目", "JC / Poly / ITE"], href: "/guides/dsa", action: "了解 DSA", tone: "challenge" },
    ],
  },
  postsecondary: {
    label: "JC / Poly / ITE", title: "从后中学到专业方向", current: "JC · Poly · ITE", target: "大学 / 就业", description: "比较 A-Level、文凭、Higher Nitec 等路径，以及升学、转轨和就业出口。", checkpoints: ["确认课程和专业方向", "查看先修科目、费用与入学要求", "安排申请、实习和后续升学时间"],
    pathways: [
      { title: "JC → University", label: "学术路径", summary: "A-Level 连接本地或海外大学，适合仍在探索学科组合的学生。", conditions: ["A-Level 科目组合", "大学专业先修要求", "申请与费用安排"], outputs: ["大学本科", "专业 / 研究方向"], href: "/schools?level=university", action: "看大学", tone: "main" },
      { title: "Poly → University / Work", label: "应用路径", summary: "文凭课程通过专业学习、实习和作品连接大学或就业。", conditions: ["GPA 与专业要求", "实习和作品集", "大学衔接或就业准备"], outputs: ["大学", "专业就业"], href: "/schools?level=university", action: "看大学出口", tone: "alternative" },
      { title: "ITE → Higher Nitec / Poly", label: "阶梯路径", summary: "通过技能课程、工作经验和进一步学习逐步扩大选择。", conditions: ["课程入学要求", "技能与实习证据", "升读或就业窗口"], outputs: ["Higher Nitec", "Poly / 就业"], href: "/schools?level=polytechnic", action: "看后续选择", tone: "challenge" },
    ],
  },
  tertiary: {
    label: "大学 / 职业", title: "从专业到下一步", current: "大学 · 专业选择", target: "深造 / 职业", description: "把专业、费用、实习、就业和研究生路径放在同一张决策表里。", checkpoints: ["确认专业内容和毕业出口", "比较学费、奖学金与生活成本", "建立实习、作品和升学证据"],
    pathways: [
      { title: "本科 → 专业就业", label: "就业路径", summary: "围绕专业能力、实习和作品集安排毕业前的职业准备。", conditions: ["专业核心能力", "实习与作品", "雇主和行业要求"], outputs: ["专业就业", "职业转换"], href: "/knowledge", action: "看知识库", tone: "main" },
      { title: "本科 → 研究生", label: "深造路径", summary: "用成绩、研究兴趣和导师方向准备荣誉学位、硕士或博士申请。", conditions: ["学术成绩", "研究方向", "申请材料与资金"], outputs: ["硕士", "博士 / 研究"], href: "/knowledge", action: "看升学知识", tone: "alternative" },
      { title: "专业调整 / 转轨", label: "替代路径", summary: "先识别能力缺口和可迁移能力，再选择证书、实习或新专业作为过渡。", conditions: ["目标岗位要求", "可迁移能力", "时间和费用边界"], outputs: ["新专业", "职业转型"], href: "/login", action: "建立档案", tone: "challenge" },
    ],
  },
  international: {
    label: "国际学生 / AEIS", title: "从国际入学开始规划", current: "目标学段 · 入学准备", target: "学校与后续路径", description: "先确认 AEIS 或其他入学要求，再安排科目准备、学校选择和长期衔接。", checkpoints: ["确认目标学段与资格", "安排英语、数学和考试准备", "把入学时间与后续升学节点对齐"],
    pathways: [
      { title: "AEIS → 小学 / 中学", label: "入学路径", summary: "根据年龄、目标年级和考试要求准备入学，再继续规划学校与课程。", conditions: ["目标年级与年龄", "英语 / 数学准备", "当年申请和考试安排"], outputs: ["小学", "中学"], href: "/guides/aeis", action: "了解 AEIS", tone: "main" },
      { title: "国际课程 → 大学", label: "国际衔接", summary: "先确认课程认证与目标大学要求，再比较学费、时间和专业出口。", conditions: ["课程认证", "大学先修要求", "申请和签证安排"], outputs: ["大学", "专业 / 就业"], href: "/schools?level=university", action: "看大学", tone: "alternative" },
      { title: "先补基础，再入学", label: "准备路径", summary: "当考试或英语数学证据不足时，先设定短期学习目标，再重新评估入学窗口。", conditions: ["当前科目诊断", "可投入的学习时间", "下一次申请窗口"], outputs: ["AEIS", "其他认可入口"], href: "/learn", action: "进入学习中心", tone: "challenge" },
    ],
  },
};

const stageList = stageOrder.map((key) => ({ key, ...stages[key] }));

export function PublicPathwayExplorer({ initialStage }: Readonly<{ initialStage: string }>) {
  const safeInitialStage = stageOrder.includes(initialStage as StageKey) ? initialStage as StageKey : "primary";
  const [activeStage, setActiveStage] = useState<StageKey>(safeInitialStage);
  const [activePathIndex, setActivePathIndex] = useState(0);
  const stage = stages[activeStage];
  const path = stage.pathways[activePathIndex] ?? stage.pathways[0];
  const stagePosition = stageOrder.indexOf(activeStage);
  const upcoming = useMemo(() => [
    { icon: Target, title: "确认当前节点", body: stage.checkpoints[0] },
    { icon: Notebook, title: "补齐关键证据", body: stage.checkpoints[1] },
    { icon: CalendarBlank, title: "放进时间表", body: stage.checkpoints[2] },
  ], [stage]);

  function selectStage(key: StageKey) {
    setActiveStage(key);
    setActivePathIndex(0);
  }

  return <section className={styles.explorer} aria-live="polite">
    <div className="container">
      <div className={styles.stageRail} aria-label="升学阶段">
        {stageList.map((item, index) => <button type="button" className={item.key === activeStage ? styles.railActive : styles.railButton} aria-pressed={item.key === activeStage} onClick={() => selectStage(item.key)} key={item.key}><span>{item.key === activeStage ? <CheckCircle size={19} weight="fill" /> : <Circle size={19} />}</span><strong>{item.label}</strong><small>{index <= stagePosition ? "当前查看" : "公开入口"}</small></button>)}
      </div>

      <div className={styles.workspace}>
        <main className={styles.mainColumn}>
          <section className={styles.pathHeader}><div><p className="eyebrow">02 · PATH MAP</p><h2>{stage.title}</h2><p>{stage.description}</p></div><div className={styles.pathMeta}><span>{stage.current}</span><ArrowRight size={16} /><strong>{stage.target}</strong></div></section>
          <div className={styles.pathGrid}>
            {stage.pathways.map((item, index) => <button type="button" className={`${styles.pathCard} ${styles[item.tone]} ${index === activePathIndex ? styles.pathSelected : ""}`} onClick={() => setActivePathIndex(index)} aria-pressed={index === activePathIndex} key={item.title}><span className={styles.pathLabel}>{item.label}</span><span className={styles.pathIcon}>{item.tone === "challenge" ? <Star size={21} weight="duotone" /> : item.tone === "alternative" ? <Scales size={21} weight="duotone" /> : <GraduationCap size={21} weight="duotone" />}</span><strong>{item.title}</strong><small>{item.summary}</small><span className={styles.pathOpen}>查看条件 <ArrowRight size={15} /></span></button>)}
          </div>

          <section className={styles.selectedPath} aria-labelledby="selected-path-title"><div className={styles.selectedHeading}><div><p className="eyebrow">03 · CURRENT VIEW</p><h2 id="selected-path-title">{path.title}</h2></div><span className={styles.publicBadge}><Sparkle size={14} />公开说明</span></div><p className={styles.selectedSummary}>{path.summary}</p><div className={styles.detailGrid}><div><h3>需要确认</h3><ul>{path.conditions.map((item) => <li key={item}><CheckCircle size={17} />{item}</li>)}</ul></div><div><h3>主要出口</h3><div className={styles.outputs}>{path.outputs.map((item) => <span key={item}>{item}</span>)}</div><p className={styles.noPromise}>出口代表可能的下一阶段，不代表个人录取结果。</p></div></div><div className={styles.selectedActions}><Link href={path.href}>{path.action} <ArrowRight size={16} /></Link><Link href="/compare">比较相关选择 <Scales size={16} /></Link></div></section>
        </main>

        <aside className={styles.sideColumn}>
          <section className={styles.nextCard}><div className={styles.sideHeading}><div><p className="eyebrow">04 · NEXT 90 DAYS</p><h2>接下来先做什么？</h2></div><Flag size={23} weight="duotone" /></div><ol>{upcoming.map((item, index) => { const Icon = item.icon; return <li key={item.title}><span>{index + 1}</span><Icon size={17} /><div><strong>{item.title}</strong><small>{item.body}</small></div></li>; })}</ol><Link href="/calendar">放进时间表 <CalendarBlank size={15} /></Link></section>
          <section className={styles.alternativeCard}><Star size={22} weight="duotone" /><h2>替代路径不是失败</h2><p>如果当前条件还不够，先补证据、调整目标或换一个入口，通常比追逐单一结果更可执行。</p><Link href="/login">建立档案后评估 <ArrowRight size={15} /></Link></section>
        </aside>
      </div>
    </div>
  </section>;
}
