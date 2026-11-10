import type { P1ParentVolunteerContent } from "./p1-parent-volunteer-content";

export const p1ParentVolunteerContent = {
  eyebrow: "LOCAL P1 DATA",
  title: "Parent Volunteer 学校清单",
  description: "已采集的学校级 Parent Volunteer 信息，包括地区、服务时数和学校公布的申请要求。所有记录在本站直接查看。",
  backLabel: "返回 P1 入学专题",
  schoolLabel: "学校",
  areaLabel: "地区",
  hoursLabel: "服务时数",
  detailsLabel: "学校要求",
  hoursValue: (hours: number) => `${hours} 小时起`,
  noHours: "未注明",
  searchLabel: "学校或地区",
  searchPlaceholder: "例如 Ai Tong、Bishan",
  allAreas: "全部地区",
  rowCount: (count: number) => `${count} 所学校`,
  totalLabel: "本地已整理",
  totalValue: (count: number) => `${count} 所`,
  filteredCount: (count: number) => `符合当前筛选：${count} 所`,
  note: "Parent Volunteer 不是保证录取；服务时数、申请窗口和附加条件应按学校要求准备。页面展示的是已采集的本地记录。",
  noData: "当前没有匹配的 PV 学校。",
} satisfies P1ParentVolunteerContent;
