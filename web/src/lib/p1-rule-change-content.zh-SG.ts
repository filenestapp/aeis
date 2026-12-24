import type { P1RuleChangeContent } from "./p1-rule-change";
import { p1RuleChange as facts, p1RuleChangeSources as sources } from "./p1-rule-change-facts";

export const p1RuleChangeContent: P1RuleChangeContent = {
  eyebrow: "2027 RULE CHANGE",
  title: "2027 年报名起，Phase 2C 规则有变",
  intro: "MOE 在 2026 年 9 月 10 日公布了新的 P1 报名框架。孩子在 2028 年读 P1 的家庭，会在 2027 年按新规则报名。",
  appliesTo: "2026 年及更早的报名不适用新规则。本站的历年学额、申请数和抽签记录，全部产生于新规则之前。",
  comparisonCaption: "旧规则与 2027 年起新规则的对照",
  comparisonHead: ["项目", "旧规则（2026 年）", "2027 年报名起"],
  comparisonRows: [
    ["Phase 2C 保留学额", "每校 40 个", "每校 60 个；P1 招生少于 180 人的学校仍为 40 个"],
    ["Phase 2B 保留学额", "20 个", "20 个，不变"],
    ["Phase 2A 结束后的剩余学额", "三分之一给 2B，三分之二给 2C", "不变"],
    ["Phase 2C 超额时的顺序", "先公民后 PR，再按住家距离", "多数学校不变；12 所学校改为双轨制"],
    ["Phase 1、2A、2B、2C Supplementary、3 的资格", "—", "不变"],
  ],
  twoTrackTitle: "12 所学校的 Phase 2C 双轨制",
  twoTrackIntro: "这些学校 2 公里内的住宅中，公共住屋不到 40%。Phase 2C 的全部学额（不只是保留的 60 个）平均分成两轨：住在 2 公里以内（≤2km），以及住在 2 公里以外（>2km）。",
  twoTrackSteps: [
    "每一轨内部不再按距离排先后。住 1 公里以内，与住 1–2 公里的优先顺序相同。",
    "先录取两轨的所有公民。某一轨的公民申请人多于学额时，在该轨内抽签。",
    "某一轨录取完公民后还有学额，会转给另一轨的公民。",
    "所有公民录取后仍有学额，才轮到 PR，剩余学额同样平均分给两轨。",
    "学额是单数时，多出的一个归 ≤2km 一轨。",
  ],
  exampleTitle: "MOE 的例子",
  example: "一所学校 Phase 2C 有 60 个学额，每轨 30 个；公民申请人中 40 人住在 2 公里以内，25 人住在 2 公里以外。>2km 一轨的 25 人全部录取，剩下的 5 个学额转给 ≤2km 一轨，于是 40 人抽签争取 35 个学额。",
  schoolListTitle: "实行双轨制的 12 所学校",
  schoolListNote: "MOE 会定期检讨名单，并表示预计不会经常变动。",
  readingTitle: "用历年数据时要注意",
  reading: [
    "增加的 2C 保留学额来自前面的阶段。Phase 2A、2B 的可用学额可能比历年少，2C 可能比历年多，因此旧的“申请 / 学额”比例不能直接套用到 2027 年。",
    "对这 12 所学校，历年 Phase 2C 的“SC<1”“SC1-2”等抽签记录不再对应 2027 年的分组。",
    "2027 年各阶段的报名日期以 MOE 公布为准，本页不预估日期。",
  ],
  sourcesTitle: "MOE 官方资料",
  sources: [
    { label: "新闻稿与常见问题（2026 年 9 月 10 日）", url: sources.pressRelease },
    { label: "P1 报名框架变动说明", url: sources.framework },
    { label: "附录 A：12 所双轨制学校（PDF）", url: sources.schoolList },
    { label: "附录 B：新旧框架对照（PDF）", url: sources.overview },
  ],
  checked: `核对日期：${facts.checkedOn}`,
  schoolNote: {
    title: "P1 报名规则从 2027 年起有变",
    allSchools: "2027 年报名起（2028 年入学），多数学校的 Phase 2C 保留学额由 40 个增至 60 个，历年比例只能作方向参考。",
    twoTrack: "这所学校从 2027 年报名起（2028 年入学）实行 Phase 2C 双轨制：学额平均分给住 2 公里以内和以外的申请人，每轨内部不再按距离排先后。历年 2C 的距离抽签记录不适用于新规则。",
    link: "查看 2027 新规则",
  },
};
