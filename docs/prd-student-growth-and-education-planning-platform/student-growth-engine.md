# 学生成长、差距与瓶颈引擎

## 1. Purpose

瓶颈引擎负责把“想去哪里”翻译成“现在做什么”。它不预测一个学生的人生，也不把一次考试变成定论；它维护一组可检查、可否决、可用新证据更新的条件。

```text
目标 → 条件 → 当前证据 → 差距 → 首要瓶颈 → 干预 → 复测 → 计划重算
```

## 2. Core Entities

### 2.1 Goal

| 字段 | 示例 |
| --- | --- |
| goal_type | secondary_school / pathway / course / skill / application |
| target | 某中学、PG3/IP、某 Poly course、AEIS 通过 |
| target_date | 2026-11-20 |
| owner | student / parent / shared |
| state | exploring / candidate / active / at_risk / achieved / archived |
| priority | primary / alternative / exploration |
| reason | 学生与家长分别填写 |
| rule_version | 适用 cohort/year 的条件版本 |

### 2.2 Requirement

一个目标由多个条件组成：

- Eligibility：身份、年龄、先修资格、申请渠道。
- Academic：总分、科目等级、知识与技能。
- Interest/Fit：兴趣、学习方式、课程偏好。
- CCA/Portfolio：参与、成绩、作品、推荐或面试准备。
- Logistics：地理、通勤、预算、时间投入。
- Process：表格、材料、开放日、报名和截止日。

Requirement 不能只保存一段文本，至少需要：`operator`、`threshold/value`、`effective_year`、`hard_or_soft`、`evidence_policy`。

### 2.3 Evidence

| 类型 | 示例 | 有效期 |
| --- | --- | --- |
| Official result | PSLE/学校成绩、考试结果 | 依场景 |
| Diagnostic | 平台诊断测评 | 通常 4–8 周 |
| Practice trend | 最近 3–5 次同知识点表现 | 滚动窗口 |
| Portfolio | CCA 赛果、项目、作品、反思 | 依目标 |
| User declaration | 兴趣、预算、通勤偏好 | 用户更新前 |
| Administrative | 身份、年龄、材料完成 | 依规则 |

每条 Evidence 保存：来源主体、采集/输入时间、证据类型、可信等级、适用范围、是否已确认。

## 3. Gap Model

每个差距结构：

```json
{
  "requirementId": "math-problem-solving-stability",
  "status": "not_met",
  "target": { "mastery": 0.75 },
  "current": { "mastery": 0.58 },
  "gap": 0.17,
  "evidenceCount": 14,
  "confidence": "medium",
  "deadline": "2026-10-15",
  "controllability": "high",
  "hardRequirement": false
}
```

### 3.1 Status

- Met：证据满足条件且未过期。
- Partially met：接近条件或表现不稳定。
- Not met：有效证据显示未满足。
- Unknown：没有足够证据；不能当作未满足或平均水平。
- Not applicable：对当前 cohort/path 不适用。

## 4. Bottleneck Taxonomy

| 类别 | 例子 | 典型干预 |
| --- | --- | --- |
| Hard eligibility | 身份/年龄/渠道不满足 | 替代申请渠道或路径，不安排刷题 |
| Academic knowledge | 分数低源于知识点缺失 | 教学 + 分层练习 + 复测 |
| Academic execution | 会做但时间/审题/稳定性差 | 定时训练、过程反馈、错因复盘 |
| Language access | AEIS/英文阅读限制其他科目 | 语言诊断、词汇/阅读/表达计划 |
| CCA/portfolio | 缺少持续证据或目标校不匹配 | 项目、记录、反思、试训/开放日 |
| Decision uncertainty | 兴趣和学习方式未知 | 体验任务、课程样例、访谈问题 |
| Administrative | 材料、日期、报名步骤 | 清单、负责人、提醒、核对 |
| Resource/logistics | 通勤、预算、可投入时间 | 调整候选、援助信息、计划减负 |
| Behaviour/routine | 任务开始率低、复习不连续 | 缩短任务、固定触发、家长支持 |

禁止把情绪、心理、医疗或学习障碍自动诊断为瓶颈。系统可以说“学习会话持续中断，原因未知”，并建议与可信成人或专业人员沟通。

## 5. Bottleneck Selection

### 5.1 Ranking Dimensions

每个 gap 计算四个独立维度，保留原始解释：

- Impact：该差距对活动目标的影响程度。
- Urgency：距离失去行动窗口的时间。
- Controllability：学生/家庭在当前周期能改变的程度。
- Evidence confidence：结论是否有足够新鲜证据。

推荐排序示意：

```text
priority = impact × urgency × controllability × evidence_weight
```

这不是对学生的“综合分”。最终值不向用户展示为 0–100 神秘评分；用户看到的是四维理由。

### 5.2 Selection Rules

1. 硬资格不满足时，它是“路径阻断项”，主操作是切换/补充路径，不与学业瓶颈混排。
2. Unknown 且高影响的条件优先生成诊断任务，而不是直接判定弱项。
3. 同时只激活一个首要瓶颈，最多两个次要瓶颈用于观察。
4. 如果学术 gap 很大但截止日遥远，而报名材料三天后截止，短期首要瓶颈应是材料。
5. 用户可以否决瓶颈；系统记录原因，并提供次选或补证据任务。

## 6. Feasibility Model

### 6.1 Output Bands

活动目标只使用以下状态，不伪装成录取概率：

- On track：关键硬条件满足，当前进展达到阶段线。
- Achievable with work：存在可控差距，有时间执行干预。
- At risk：一个或多个高影响差距接近截止日，或趋势持续恶化。
- Blocked：硬资格或不可恢复截止日阻断当前路径。
- Unknown：关键证据不足。

### 6.2 What Changes Feasibility

- 新成绩或诊断结果。
- 学习掌握度达到稳定门槛。
- 目标/估分/偏好修改。
- 政策、cutoff、日期或课程条件更新。
- 材料/CCA/作品证据完成。
- 时间预算或通勤约束改变。

### 6.3 What Does Not Change Feasibility Alone

- 单次练习正确。
- 阅读一篇知识文章。
- 勾选完成但没有结果证据。
- AI 的自然语言鼓励。
- 第三方综合排名变化。

## 7. Intervention Plan

每个瓶颈产生一个最短有效计划：

| 字段 | 要求 |
| --- | --- |
| hypothesis | 为什么这是当前首要限制 |
| objective | 7 天后要改善什么 |
| tasks | 3–5 个，每次 10–30 分钟 |
| success criteria | 可观察，不能只写“更好” |
| reassessment | 复测题组、材料核对或人工确认 |
| fallback | 未改善时改变任务/目标/支持方式 |
| load | 总时间预算和负责人 |

### 7.1 Academic Example

目标：保持当前六校方案中的“适配”层。  
瓶颈：Math multi-step word problem 的建模错误，最近 12 题正确率 50%，错误集中在条件关系而非计算。  

七天计划：

1. 10 分钟微诊断，确认 bar model/ratio/units 三类错因。
2. 两次各 20 分钟分层练习，每题必须先标条件再计算。
3. 一次 AI 过程批改，只反馈建模步骤，不先给最终答案。
4. 第 7 天完成 6 题新题复测。

解除标准：6 题中至少 5 题建模步骤正确，且两次练习均无相同错因；否则继续观察而不提升计划可行性。

### 7.2 Non-academic Example

目标：探索 DSA 篮球路径。  
瓶颈：不是“CCA 不够强”，而是没有可验证的长期证据。  

七天计划：整理最近一年训练/比赛记录、请教练确认两项能力、写一次 150 字反思、选择两所学校核对当年 DSA talent area。完成后更新证据完整度，不自动判断会被录取。

## 8. Evidence-to-Plan Update

### 8.1 Recalculation Triggers

- Immediate：硬资格/截止日/官方规则改变，用户修改目标或关键成绩。
- After session：阶段测评或复测完成。
- Daily batch：题库掌握度和任务状态聚合。
- Weekly：计划回顾、瓶颈排序和负荷平衡。

### 8.2 User-facing Diff

```text
发生了什么：Math 应用题复测达到解除标准。
计划影响：首要瓶颈从“建模稳定性”变为“English comprehension evidence不足”。
没有改变：六校组合不需要调整；通勤仍未纳入。
下一步：完成 20 分钟 English 阅读诊断。
```

## 9. Human Control and Appeals

- 用户可标记“这个瓶颈不准确”“条件不适用”“我暂时不解决”。
- 否决必须提供可选原因，也允许自由说明。
- 高影响硬条件由运营或规则 owner 复核后发布。
- 学习证据被批改申诉改变时，系统重新计算受影响的 mastery、瓶颈和计划版本。
- 任何计划重算都保留前一版本，不静默覆盖家庭已经确认的决定。

## 10. Quality Gates

- 目标规则至少经过 product + domain reviewer 审核。
- 所有 requirement 有适用 cohort/year 和数据 freshness。
- Unknown 不得自动转为 Not met。
- 瓶颈建议必须至少引用一条 requirement 与一条 evidence；证据不足只能建议诊断。
- 解除必须满足明确 evidence policy。
- 回归测试覆盖规则变化前后的 cohort、边界分数、身份和空数据。
