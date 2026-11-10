import type { PathwayContent } from "./pathway-content";

export const pathwayContent = {
  metadata: {
    title: "升学路径｜从小学到大学的公开规划指南",
    description: "按当前阶段查看新加坡小学、中学、JC、Poly、ITE、大学和 AEIS 的升学路径、关键条件、替代方案与下一步行动。无需登录即可开始。",
    socialDescription: "公开理解新加坡不同学段的升学路径与下一步行动。",
    imageAlt: "家庭查看升学路径",
  },
  breadcrumb: { home: "首页", current: "升学路径" },
  stages: {
    primary: {
      label: "小学 / P6", title: "从 P6 到中学", current: "P6 · PSLE", target: "中学入口", description: "把 PSLE、Posting Group、Full SBB、IP 和学校选择放在同一张图里。", checkpoints: ["确认 PSLE 科目与整体结果", "理解 Posting Group / Full SBB 的选择范围", "比较学校课程、通勤和入学安排"],
      pathways: [
        { title: "Posting Group → Full SBB", label: "主路径", summary: "先按 PSLE 结果进入中学，再根据科目表现选择不同科目水平组合。", conditions: ["PSLE 结果与对应分组要求", "中一科目与学校安排", "学校选择和报名时间"], outputs: ["中学", "JC / Poly / ITE"], href: "/guides/psle-cutoff", action: "看 PSLE 截分点", tone: "main" },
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
  },
  hero: { eyebrow: "PUBLIC PATHWAY EXPLORER", title: "先看清下一站，再决定怎么走", description: "从当前阶段、目标出口和关键条件开始。公开查看路径结构、替代方案与近期行动；需要结合孩子的成绩和目标时，再建立家庭档案。", schools: "找学校", calendar: "看重要日期", noSignIn: "公开查看 · 无需登录", noteTitle: "路径不是单选题", noteDescription: "每一阶段都保留主路径、替代路径和需要补证据的地方。" },
  directory: { eyebrow: "STAGE DIRECTORY", title: "其他阶段也可以从这里开始", description: "如果你正在为下一位家庭成员或不同学段做准备，可以直接打开对应的公开路径。" },
  guide: { eyebrow: "FOR FAMILIES AND STUDENTS", title: "怎么使用这张路径图？", cards: [{ title: "先确认节点", description: "先确认当前学段、目标学段和关键时间，不要从某一所学校的名字直接倒推整条路径。" }, { title: "再比较选择", description: "把课程、学校环境、历年参考、通勤和孩子的投入放在一起看，避免只看单一数字。" }, { title: "最后建立档案", description: "登录后保存目标和候选学校，系统才会进一步识别瓶颈、补证据并生成可执行计划。" }] },
  conversion: { eyebrow: "NEXT STEP", title: "想知道哪条路对你的孩子更可行？", description: "公开路径负责解释结构；学生档案负责补充当前成绩、兴趣、通勤和家庭目标。", createProfile: "建立学生档案", compare: "先比较学校" },
  faq: { eyebrow: "FAQ", title: "家长和学生常问", items: [{ question: "历史截分点可以直接当成录取概率吗？", answer: "不可以。历史截分点只能帮助理解过去批次的竞争区间，不能代表当年录取概率或录取保证。" }, { question: "没有学生档案也可以查看升学路径吗？", answer: "可以。公开路径、学校资料、基础比较和时间安排无需登录；登录后才会结合孩子的成绩、目标和通勤条件做个性化分析。" }, { question: "外国学生应该先看哪一条路径？", answer: "通常先确认目标学段和 AEIS 或其他入学要求，再比较学校、准备科目和安排时间表；具体资格以当年官方规则为准。" }] },
  explorer: { stageRailLabel: "升学阶段", currentViewing: "当前查看", publicEntry: "公开入口", mapEyebrow: "02 · PATH MAP", openConditions: "查看条件", selectedEyebrow: "03 · CURRENT VIEW", publicExplanation: "公开说明", confirm: "需要确认", outputs: "主要出口", noPromise: "出口代表可能的下一阶段，不代表个人录取结果。", compare: "比较相关选择", nextEyebrow: "04 · NEXT 90 DAYS", nextTitle: "接下来先做什么？", checkpoints: ["确认当前节点", "补齐关键证据", "放进时间表"], calendar: "放进时间表", alternativeTitle: "替代路径不是失败", alternativeDescription: "如果当前条件还不够，先补证据、调整目标或换一个入口，通常比追逐单一结果更可执行。", assess: "建立档案后评估" },
} satisfies PathwayContent;
