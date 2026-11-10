import type { KnowledgeContent } from "./knowledge-content";

export const knowledgeContent = {
  metadata: { title: "升学知识库", description: "按孩子所处阶段组织的新加坡升学规划知识：P1、国际家庭与 AEIS、中学 DSA、Poly、JC 与大学。" },
  hero: { eyebrow: "规划知识库", title: "不是资讯流，\n是你的升学路线图。", description: "从孩子现在所处的阶段开始，先找到要解决的决策，再阅读最相关的说明与数据。" },
  journeyLabel: "选择升学阶段",
  tracks: [
    { id: "p1", stage: "小学起步", title: "P1 入学规划", description: "先确认家庭身份、报名阶段与住家安排，再比较学校和历年申请情况。", nextStep: "建立适合家庭的学校短名单", dataHref: "/schools?level=primary", dataLabel: "查看小学资料", guideHref: "/guides/p1-registration", guideLabel: "阅读 P1 指南", matchPattern: "primary 1|\\bp1\\b|kindergarten|小一" },
    { id: "international", stage: "国际家庭", title: "AEIS 与入学安排", description: "围绕考试资格、年龄、时间线和学校分配，安排抵新前后的准备。", nextStep: "确认适用考试窗口与备选路径", dataHref: "/schools?level=primary", dataLabel: "浏览学校资料", guideHref: "/guides/aeis", guideLabel: "阅读 AEIS 指南", matchPattern: "aeis|s-aeis|international student" },
    { id: "secondary", stage: "中学阶段", title: "S1、DSA 与长期兴趣", description: "把 PSLE、DSA 项目、CCA 发展和学校适应度放进同一个选择框架。", nextStep: "同时准备 DSA 和常规入学方案", dataHref: "/schools?level=secondary", dataLabel: "比较中学资料", guideHref: "/guides/dsa", guideLabel: "阅读 DSA 指南", matchPattern: "secondary|\\bdsa\\b|posting|psle" },
    { id: "post-secondary", stage: "升学衔接", title: "JC、Poly、ITE 与大学", description: "从课程兴趣、录取要求、费用和下一阶段衔接一起规划。", nextStep: "先选路径，再比较课程和学校", dataHref: "/schools?level=polytechnic", dataLabel: "查看升学资料", guideHref: "/methodology", guideLabel: "了解录取指标", matchPattern: "post-secondary|junior college|polytechnic|university|\\bite\\b|tertiary" },
    { id: "returning", stage: "转换与返新", title: "海外返新与转学", description: "为回到新加坡就学的家庭整理学位申请、过渡和适应安排。", nextStep: "确认所处年级的安置流程", dataHref: "/schools", dataLabel: "探索学校选择", guideHref: "/guides/p1-registration", guideLabel: "查看入学说明", matchPattern: "returning singaporean|overseas|leave of absence|immersion" },
  ],
  reading: { eyebrow: "先读这些", pending: "相关资料正在整理中。" },
  stagePrefix: (number: number, stage: string) => `阶段 ${number} · ${stage}`,
  note: { title: "如何使用这页", description: "每次只从一个阶段开始：先看规则与时间线，再回到学校资料比较选择；不要把不同阶段的指标混在一起判断。", syllabus: "阅读小学教学大纲专题 →", methodology: "查看各项数据的阅读方法 →" },
} satisfies KnowledgeContent;
