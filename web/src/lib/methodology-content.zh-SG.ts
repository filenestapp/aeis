import type { MethodologyContent } from "./methodology-content";

export const methodologyContent = {
  metadata: { title: "指标说明", description: "了解 P1、PSLE COP、JC L1R5、CCA 排名与大学 IGP 的定义与阅读方法。" },
  hero: { eyebrow: "METRICS", title: "升学指标说明", description: "不同教育阶段的数据不能直接放在同一条排名轴上。本页说明各项结果的含义与阅读方式。" },
  sections: [
    { title: "先确认量尺再比较", description: "距离、需求标签和匹配度用于辅助规划；P1、COP、CCA 与大学 IGP 应按各自的定义分别理解。" },
    { title: "P1 Registration", description: "按学校、年份、phase 展示 vacancy、applicants、taken up 与 ballot detail。申请人数超过学额不等于所有申请者处于同一个抽签组别。历年记录都产生于 2027 年 Phase 2C 新规则之前。" },
    { title: "中学与 JC", description: "中学使用 PSLE Achievement Level；JC 常见 L1R5。数值越低通常代表入学竞争更高，但课程、附属关系与分流必须一起阅读。" },
    { title: "大学 IGP", description: "IGP 是往年录取成绩分布参考，并非保证录取的硬性截分点。平台同时展示 grade profile、RP、GPA 与 intake。" },
  ],
} satisfies MethodologyContent;
