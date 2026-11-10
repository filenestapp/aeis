# 学习中心 V2 产品规格

状态：Review  
Owner：Product + Academic + Engineering  
更新日期：2026-08-19  
适用范围：P5–P6 首发，按同一模型扩展到其他年级与科目  
依据：用户确认的学习中心方向、2026-08-19 现状审查、现有题库与学习运行时数据  
Confidence：High（产品方向）；Medium（题目标签质量、打印回收方式和首批内容覆盖仍需验证）

## 1. Executive Summary

学习中心是学生使用题目、形成学习证据和消灭错题的唯一用户入口。**Question Bank 是后台内容基础设施，不是面向学生或家长的导航、页面或卖点。**

首发学习闭环：

```text
当前学生年级 → 选择科目 → 整卷 / 诊断 / 错题复习 / 针对练习
             → 在线作答或打印 → 批改与错因 → 错题库
             → 真题复测或 AI 举一返三 → 掌握证据 → 下一次复习
```

学习中心的核心价值不是“有多少题”，而是确保每一道被分配的题都适合当前学生、可追溯到教学大纲、有明确难度与知识点，并能把错误转化成可验证的后续学习。

## 2. Product Decisions

1. 题库只在后台存在。学生端不提供 `/question-bank` 浏览器，不在主导航、公开站、营销文案或 sitemap 中露出题库。
2. 当前学生档案中的 `grade` 是内容筛选的第一道硬门槛；学习中心不默认允许学生浏览其他年级。
3. 每个科目同时支持整张试卷与短诊断，两者使用不同蓝图、计时、反馈和证据权重。
4. 在线测试与打印是同一份 assessment form 的两个 delivery mode，题目版本、顺序、分值和结果必须可核对。
5. 错题库是学习中心的一级产品对象和首要回访入口，不是“到期数量”或普通复习队列的别名。
6. 复测优先从已审核真题中选择未见过的等价题；AI 变式用于补充练习，不伪装成真题，也不默认用于高影响测评。
7. 每道可分配题必须绑定教学大纲版本、知识点、技能、难度、题型、答案、评分规则、来源与权利状态。
8. 教育规划目标可以影响推荐理由和优先级，但**不得成为开始诊断、整卷测试或错题复习的前置条件**。

## 3. Goals and Non-goals

| Type | Statement | Measurement |
| --- | --- | --- |
| Goal | 学生进入学习中心后只看到符合当前年级的科目和任务 | 跨年级错误分配率 = 0 |
| Goal | 学生可在一个科目内选择整卷、诊断、错题复习或针对练习 | 受支持科目四类入口均有可用/不可用说明 |
| Goal | 在线和打印结果进入同一学习记录 | assessment form 与 attempt 可双向追溯 |
| Goal | 每一道错题都有错因、知识点、纠正动作和复测状态 | 合格错题记录完整率 = 100% |
| Goal | 题目选择和反馈可解释 | 100% 分配记录含 `selection_reason` 和 syllabus tag |
| Goal | AI 变式不降低内容可信度 | AI 题目来源标识率 = 100%；未经审核不得进入正式测评 |
| Non-goal | 让学生自由浏览或下载后台题库 | 避免答案泄露、版权风险和无目的刷题 |
| Non-goal | 用题量、时长或连续打卡替代学习效果 | 以错题解决和合格复测证据为主 |
| Non-goal | 由 LLM 自行决定教学大纲、正确答案、分数或难度 | 结构化规则、教研审核和统计校准优先 |
| Non-goal | 一次上线覆盖所有年级和科目 | 每个 grade × subject 独立通过内容门槛 |

## 4. Users and Primary Jobs

| User | Primary job | Product response |
| --- | --- | --- |
| 学生 | 知道现在练什么、为什么错、怎样证明已经会了 | 简明任务入口、逐题反馈、错题生命周期、复测 |
| 家长 | 为孩子选择合适练习，打印材料，看到需要支持的地方 | 年级锁定、科目/模式选择、打印、趋势与支持动作 |
| 教研 | 确保题目适配大纲、答案可靠、难度合理且可发布 | 标签审核、版本、抽检、权利与发布门禁 |
| 内容运营 | 批量导入、修复和维护试卷与题目 | 私有内容后台、校验报告、问题队列 |
| AI/数据团队 | 生成安全变式、校准难度和提升推荐质量 | 结构化上下文、lineage、评估集、线上监控 |

## 5. Information Architecture

### 5.1 Student Learning Home

页面必须持续显示当前学生、年级与当前科目。主内容按以下优先级排列：

1. **错题待复测**：到期数量、最需要解决的知识点、预计用时和“开始复测”。
2. **继续未完成内容**：恢复整卷、诊断或练习，显示已完成进度。
3. **选择学习方式**：整张试卷、快速诊断、针对练习、错题库。
4. **科目掌握概览**：只显示有足够证据的知识点；证据不足显示“待诊断”。
5. **最近反馈与下一步**：显示具体错误、解释、建议和复测入口。

学习中心首页不能以“先建立升学目标”作为空状态。没有目标时仍允许进入 grade-bound 学习，并使用“了解当前水平”作为推荐理由。

### 5.2 Parent View

- 切换已授权学生并查看其锁定年级。
- 按科目发起整卷、诊断、打印或错题复测。
- 查看知识点趋势、错题状态和可执行支持动作。
- 查看原题与原始答案前经过明确展开，不默认形成逐题监控页面。

### 5.3 Internal Content Operations

题库管理仅在内部 `/ops/content` 或等价受限后台提供：导入、标签、审核、权利、版本、下线、统计与回归。家庭账户不可进入，搜索引擎不可索引。

## 6. Grade and Subject Eligibility

1. `current_student_id` 与已确认 `grade` 决定默认内容范围。
2. 学生切换后，所有 session、错题、掌握度、推荐和打印任务同步切换，不保留前一个学生的可见状态。
3. 年级未知时，先要求家长/学生确认年级；不得把未知映射为 P6 或“平均水平”。
4. 升年级时保留历史 attempt，但新分配只使用新年级和有效 syllabus version；旧错题按知识点映射置信度决定迁移、归档或重新诊断。
5. 科目只有在通过内容门槛后可用。未通过时显示范围和原因，不用 AI 临时生成内容冒充完整科目。
6. 内部教研可跨年级检索，学生端默认不可跨年级；任何例外必须由家长明确发起并记录原因。

## 7. Learning Modes

| Mode | Purpose | Composition | Feedback | Evidence weight |
| --- | --- | --- | --- | --- |
| Whole paper | 模拟真实整卷与阶段表现 | 保留 paper/form、题序、分值、section 和时限 | 提交后给整卷与逐题反馈 | High，前提是环境与评分满足门槛 |
| Diagnostic | 快速定位知识缺口 | 按 grade × subject blueprint 覆盖关键节点；通常 10–25 分钟 | 完成后立即给弱项、置信度和下一步 | Medium/High，取决于覆盖与题型 |
| Targeted practice | 针对一个或少量知识点练习 | 根据 mastery、错因、难度和近期曝光选择 | 可使用提示阶梯和即时讲解 | Medium |
| Wrong-answer retest | 验证错误是否真正解决 | 首选同知识点、相近难度的未见真题；必要时审核过的 AI 变式 | 先作答后对照原错因 | High when passed under reassessment rules |

诊断不依赖升学目标。目标存在时，系统可以把诊断结果连接到瓶颈和计划，但不能改变题目是否适合当前年级的硬门槛。

## 8. Whole Paper Contract

一张可发布试卷至少包含：

- `paper_id`、`paper_version`、名称、年份、年级、科目、来源、权利状态。
- section、题序、分值、建议/正式时限、允许工具和 instruction。
- 每一题固定到 immutable `question_version_id`。
- online form 与 print form 的内容 hash；如随机化，保存具体 form manifest。
- 答案、评分规则、总分校验和缺页检查。

整卷可从学习中心的科目页发起，不进入后台题库浏览。学生可查看“某年/某类型试卷”这一学习对象，但不能任意翻阅全部题目和答案。

## 9. Online and Print Delivery

### 9.1 Online

- 开始前显示年级、科目、模式、题量、预计/限制时间、反馈时机和是否计入掌握度。
- 每题服务端自动保存；刷新、断网和换页可恢复。
- 题目导航显示已答/未答/标记检查，不提前暴露对错。
- 提交幂等；只生成一个 final attempt 和一个 grading workflow。
- 结果页必须提供整卷摘要、逐题结果、错因、解法、知识点、难度、错题入库状态和下一步。

### 9.2 Print

- 生成带 assessment form ID、匿名 attempt code/QR、版本和页码的打印包。
- 可选包含答题纸；答案与解析不与学生卷默认同包展示。
- 打印内容与 online form 使用同一 manifest，生成后不可静默改题。
- 结果回收首发支持家长/学生手工录入客观题答案和得分；图片/OCR 回收进入 later gate，低置信度必须人工确认。
- 纸面结果进入错题库前必须有可追溯的题号映射和确认状态。

## 10. Wrong-answer Library

### 10.1 Definition

错题库保存的是“学生对某个不可变题目版本的一次错误及其纠正过程”，不是题目的复制，也不是普通复习到期列表。

每条错题至少包含：

- student、subject、grade、syllabus version、question version、source paper/form。
- 原始作答、正确答案、得分、提交时间、作答模式和使用过的提示。
- 主/次知识点、技能、认知要求、难度与标签置信度。
- 错因：概念、方法、计算、审题、表达、粗心、未作答或待确认。
- 讲解与纠正动作、首次错误时间、最近复测时间、下次到期时间。
- 状态与证据：`new → explained → practising → retest_due → verified → resolved`；新证据可重新打开。

### 10.2 Product Behavior

- 答错后自动创建或更新错题记录；同题重复错误聚合为同一学习问题，但保留每次 attempt。
- 学生可按科目、知识点、错因、状态和到期时间查看；默认先显示“今天该解决的”。
- 每条错题提供：查看原题、查看讲解、做相似题、真题复测、稍后复习。
- “已看解析”不等于解决；只有满足复测 policy 才进入 `resolved`。
- 原题因权利到期不能再次展示时，保留学习证据和标签，改用有权利的等价题复测。
- 家长摘要显示聚合趋势和支持动作；学生保留逐题控制权。

## 11. AI Variation and Real-question Retest

### 11.1 Selection Policy

1. 高影响复测和阶段测评优先使用已审核、未见过、标签匹配的真题。
2. AI 变式用于增加练习覆盖、改变表面情境或提供多步脚手架，不默认作为正式 mastery 结论的唯一证据。
3. 选题按 grade、subject、syllabus version、knowledge node、skill、difficulty band、item type、近期曝光、权利和 publish state 过滤。
4. 不足时明确说明“暂无足够的已审核复测题”，不能悄悄降级到其他年级或未审核内容。

### 11.2 AI Generation Contract

AI 生成题必须：

- 引用 approved seed/template、目标知识点、年级、难度、题型、答案规则与禁止范围。
- 保存 `generated_from` lineage、prompt/template version、model version 和生成时间。
- 通过答案可解性、唯一性、数值边界、语言、重复度、版权相似度和教研审核。
- 明确标记“AI 练习题”，不得显示为真题、校方试卷或官方题目。
- 默认状态为 Draft；未审核不能进入整卷、诊断或正式复测。

## 12. Syllabus and Question Tagging

### 12.1 Required Tag Schema

| Dimension | Required fields |
| --- | --- |
| Curriculum | country, stage, grade, subject, subject_level, syllabus_version, effective_year |
| Knowledge | strand, topic, subtopic, knowledge_node_id, prerequisite_nodes, tag_weight |
| Skill | skill, cognitive_demand, process_skill, misconception_candidates |
| Difficulty | difficulty_band, estimated_p_value, difficulty_confidence, calibration_cohort |
| Assessment | item_type, response_type, marks, expected_minutes, calculator/tool policy |
| Content | language, assets, answer, accepted_equivalents, rubric_version |
| Provenance | source_type, source_paper_id, exam_year, original_question_number, lineage |
| Governance | rights_status, publish_state, review_status, reviewer, reviewed_at |

一道题可绑定多个知识点，但必须有一个 primary node；多标签需保存权重和依据。难度分为教研预估与数据校准两部分，不能只保存一个无来源的 `easy/medium/hard`。

### 12.2 Tagging Workflow

```text
PDF/Authoring → structure extraction → deterministic suggestions
              → syllabus retrieval + AI tag proposal
              → academic review → accepted tags → publish gate
              → attempt statistics → difficulty recalibration
```

- 自动化只能提出标签建议与置信度，不能直接发布。
- 教研审核界面同时显示题干、答案、来源页、候选 syllabus 片段和冲突标签。
- syllabus version 更新时生成迁移建议，不覆盖历史标签；低置信度映射进入复核。
- 当前导入的 3,147 道题中，只有内容质量状态为 `accepted` 的题可进入标签发布队列；`review` 题先完成人工内容校验。
- 当前 `syllabus_question_matches` 为空，必须完成回填和抽样验收后，才能声称现有真题库已支持按知识点选题。

### 12.3 Quality Gates

- Grade/subject/syllabus primary tag reviewer agreement ≥98%。
- Primary knowledge node agreement 达到教研批准阈值；分歧必须有 adjudication。
- 每个知识点至少具备诊断覆盖、练习覆盖和两个未见复测候选，才显示为“可完整学习”。
- 客观题答案回归 ≥99.5%；开放题按题型设 rubric agreement gate。
- 题目发布前 rights、answer、rubric、source、tags、reviewer 均不可为空。

## 13. Grading and Feedback

评分优先级：确定性评分器 → 受限 rubric 评分 → 低置信度人工复核。LLM 不决定答案规则、满分或掌握度。

每次反馈至少返回：

- 分数、正确性、答案证据、评分器/rubric 版本与置信度。
- 具体错因、可执行纠正、完整解法和一个不泄露后续复测答案的提示。
- syllabus/知识点、难度、是否进入错题库、下一次复测方式。
- 低置信度时显示“待确认”，不更新 mastery，不生成确定性结论。

结果页不能只显示总分或把唯一出口指向“我的规划”。

## 14. Functional Requirements

| ID | Requirement | Priority | Acceptance criteria |
| --- | --- | --- | --- |
| LC-001 | 题库仅作为内部内容服务 | Must | 用户导航、公开页面、sitemap 无题库入口；内部接口受 ops 权限保护 |
| LC-002 | 按当前学生年级筛选 | Must | 未确认年级先补资料；任何分配都记录 grade 与 syllabus version |
| LC-003 | 按科目提供整卷 | Must | 试卷身份、题序、分值、时限、版本与 source 可追溯 |
| LC-004 | 按科目提供诊断 | Must | 不要求教育目标；blueprint 覆盖与置信度可解释 |
| LC-005 | 支持在线作答 | Must | 自动保存、恢复、幂等提交、逐题反馈和错题入库通过 |
| LC-006 | 支持打印与结果回收 | Must | print manifest 与 online form 一致；录入结果可确认和追溯 |
| LC-007 | 提供一级错题库 | Must | 可见原错、错因、知识点、状态、到期和复测；通过 policy 才解决 |
| LC-008 | 支持真题随机复测 | Must | 从已审核、未见、同年级/知识点/难度的真题选择并记录理由 |
| LC-009 | 支持 AI 举一返三 | Should | 明确 AI 标签、保存 lineage、通过审核，不冒充真题 |
| LC-010 | 每题绑定教学大纲标签 | Must | syllabus version、primary node、difficulty、type、rights、reviewer 完整 |
| LC-011 | 结果形成掌握证据 | Must | 证据权重考虑模式、提示、重复曝光、评分与标签置信度 |
| LC-012 | 错题与复习排程分离 | Must | 错题保存错误生命周期；review schedule 只负责何时复习 |

## 15. States and Recovery

必须设计并验收：loading、无年级、无可用科目、内容不足、无错题、未完成 session、打印生成失败、离线、提交中、评分中、低置信度、标签待确认、权利到期和成功结果。

- 无教育目标：学习仍可开始，规划连接显示为可选。
- 无错题：显示“目前没有待解决错题”，并提供诊断或整卷入口。
- 内容不足：说明缺哪个年级/知识点/模式，不跨年级补题。
- 本地化：用户可见文案完整支持 `zh-SG` / `en-SG`，禁止出现 raw key 或中英混排占位文案。
- 可访问性：结果、对错和状态不能只依赖颜色；重复“保存答案”按钮需带题号可访问名称；200% zoom 和 390 px 不截断主操作。

## 16. Analytics and Success Metrics

- Grade eligibility violation = 0。
- Wrong-answer record completeness = 100%。
- 28 天错题 `resolved` rate、首次错误到合格复测的中位天数。
- 诊断完成率、整卷完成率、打印结果回收率。
- 真题复测与 AI 变式的通过率、复发率和后续 mastery 稳定性分开统计。
- 标签覆盖率、审核一致率、标签返工率、难度预估与实测偏差。
- 结果页到“查看错题/开始复测”的转化，不把题量或时长作为单独成功指标。

事件不得记录原始答案或可识别儿童的自由文本。详细定义见 [analytics-plan.md](analytics-plan.md)。

## 17. Rollout

### Gate A — Content foundation

- 移除学生端题库入口；保留内部内容后台。
- 建立 syllabus tag schema 和审核工作流。
- 对 884 道当前 `accepted` 题优先回填 grade/subject/syllabus/knowledge/difficulty 标签并抽检。
- 把学习运行时从 21 个 seed question versions 迁移到已审核内容适配层。

### Gate B — Learning Center core

- 年级硬过滤、科目页、诊断与整卷 online form。
- 完整结果页和一级错题库。
- 真实题复测与掌握证据。

### Gate C — Print and AI reinforcement

- 打印 manifest、答题回收与核对。
- AI 变式 draft/review/publish 流程。
- 按真实表现校准难度和复习策略。

每个 gate 先覆盖 P6 Mathematics，再扩展 P5 Mathematics、P6 English 和 Science；每个 grade × subject 独立验收。

## 18. Risks and Open Questions

| Risk / question | Current position | Owner |
| --- | --- | --- |
| 导入题目内容质量不一致 | `review` 内容不可分配；accepted 仍需标签抽检 | Academic |
| 真题版权与打印权利不同 | rights model 区分 online、print、derivative 和 AI use | Content/Legal |
| 打印后如何低成本回收答案 | MVP 先手工确认；OCR 在准确率 gate 后开放 | Product/Engineering |
| 难度标签缺少实测数据 | 同时保存预估、置信度和 cohort statistics | Academic/Data |
| AI 变式过于相似或答案不唯一 | 相似度、求解和人工审核阻断发布 | AI/Academic |
| 错题库造成负面压力 | 默认聚焦“待掌握”与下一步，不用羞辱性红色累计 | Design/Academic |

尚待确认：首发打印是否允许包含原始学校/机构名称；哪些授权内容允许 derivative AI generation；错题原始答案对学生与家长的默认可见范围。
