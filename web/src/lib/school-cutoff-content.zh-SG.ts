export const schoolCutoffContent = {
  eyebrow: "RECENT THREE-YEAR READ",
  heading: "近三年 AL 综合评估",
  intro: "根据近三年可比的 PSLE AL 记录，估算下一学年的参考范围并判断方向。不同 stream、附属关系和量尺会分开比较。",
  forecastLabel: "预估 AL 范围",
  forecastHint: (year: number | undefined, startYear: number | undefined, endYear: number | undefined) => year && startYear && endYear
    ? `${year} 学年参考 · 基于 ${startYear}–${endYear}`
    : "近三年可比记录不足",
  observedLabel: "近三年实际范围",
  observedHint: "仅汇总可连续比较的路径",
  trendLabel: "趋势",
  trendHint: (delta?: number) => delta === undefined ? "没有足够的连续年份" : `中位变化 ${delta > 0 ? "+" : ""}${delta.toFixed(1)} AL`,
  pathLabel: "可比路径",
  pathHint: (paths: number, years: number) => `${paths} 条路径 · ${years} 个年份`,
  confidenceLabel: "评估可信度",
  confidence: {
    high: "较高",
    medium: "中等",
    low: "较低",
  },
  trend: {
    tightening: "近年趋紧",
    stable: "近年稳定",
    loosening: "近年放宽",
    insufficient: "趋势资料不足",
  },
  trendExplanation: {
    tightening: "可比路径的 AL 中位点较早期下降；分数越低通常代表竞争更紧。",
    stable: "可比路径的 AL 中位点变化有限，暂未显示明确方向。",
    loosening: "可比路径的 AL 中位点较早期上升；仍需结合当年名额和申请情况。",
    insufficient: "没有至少两年可连续比较的相同路径，不能可靠判断趋势。",
  },
  excludedYears: (years: number[]) => `另有 ${years.join("、")} 年记录因 stream、附属关系或量尺不同，未混入趋势计算。`,
  yearlyLabel: "年度可比参考",
  recordsLabel: (records: number, paths: number) => `${records} 条记录 · ${paths} 条路径`,
  disclaimer: "这是基于历史记录的方向性估算，不是 MOE 预测，也不是录取概率或保证。",
  insufficientTitle: "暂时不足以做三年趋势判断",
  insufficientBody: "该校目前没有至少两年相同口径的 PSLE AL 记录；页面仍保留原始年度参考。",
} as const;
