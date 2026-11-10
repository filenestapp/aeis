# 数据、AI 与权限架构

## 1. Architecture Goals

- 复用现有 Next.js、Go、PostgreSQL 和学校采集数据。
- 将家庭/学生数据与公共学校/内容数据隔离。
- 所有高影响结论有规则版本、证据、置信度和审计。
- LLM 不能绕过权限、业务规则、评分器或内容权利。
- 支持从 PSLE 扩展到 P1、AEIS、DSA、SEC/PSE、Poly/University，而不重做核心实体。

## 2. Service Boundaries

```mermaid
flowchart TB
    Web["Next.js Web\nParent and Student UX"] --> API["Go API Gateway\nAuth · RBAC · Rate limit"]
    API --> Profile["Family/Profile Service"]
    API --> Plan["Planning Service"]
    API --> Learning["Learning Service"]
    API --> Content["Content/School Query Service"]
    API --> AI["AI Orchestrator"]
    Plan --> Rules["Versioned Decision Rules"]
    Learning --> Grading["Deterministic + Rubric Grading"]
    Learning --> Mastery["Mastery and Review Scheduler"]
    AI --> Tools["Allowlisted Planning/Learning Tools"]
    Profile --> PG[(PostgreSQL)]
    Plan --> PG
    Learning --> PG
    Content --> PublicData[(School and Content Data)]
    AI --> Trace[(AI Trace and Evaluation Store)]
    Files["Object Storage\nUploads and answer images"] --> Learning
```

初期可以保持模块化单体，不需要立即拆微服务；边界先体现在 Go package、数据库 schema 和 API contract。

## 3. Identity and Permission Model

### 3.1 Roles

| Role | Scope | Key permissions |
| --- | --- | --- |
| family_owner | Family | 管理成员、学生、同意、订阅、导出/删除；查看全部家庭计划 |
| guardian | Assigned students | 查看/编辑获授权学生；不能删除家庭或改变 owner |
| student | Own student profile | 完成学习、查看共享目标、提出调整；不能查看家长私密备注 |
| educator_guest | Explicit assignments, later | 只查看授权学习摘要/任务；默认无学校计划权限 |
| content_reviewer | Content workspace | 审核题目/rubric；不能查看学生身份 |
| support_admin | Time-bound support | 仅工单授权资源；敏感字段掩码；全审计 |
| system_admin | Platform | 基础设施权限；默认不能浏览学生内容 |

### 3.2 Access Rules

- 所有家庭资源主键包含 `family_id`，所有学生资源包含 `student_id`，每次请求执行 membership 检查。
- “知道一个 ID”不能访问对象；使用不可枚举 ID 只是补充，不替代授权。
- 内容 reviewer 的质量样本默认去标识化，只包含作答所需年龄/年级和语言。
- 支持人员临时访问需要工单、目的、到期时间和审计。
- 导出/删除/邀请/权限变更等高风险操作需要近期认证。

## 4. Core Data Model

### 4.1 Family and Profile

| Table | Purpose |
| --- | --- |
| users | 账号、登录、安全状态，不存学习画像 |
| families | 家庭容器、owner、locale、timezone |
| family_memberships | 用户角色、状态、邀请、权限范围 |
| students | 学生最小身份、显示名、出生年/月或年龄段、阶段 |
| student_profile_fields | 版本化档案字段、值、来源、置信度、可见性、更新时间 |
| student_school_enrolments | 当前/历史学校和学段 |
| consents | 目的、主体、版本、授予/撤回时间 |
| notification_preferences | 按学生/事件/渠道设置 |
| notification_deliveries | 去重的通知 outbox、投递状态、重试时间和有限错误码；不存邀请原始 token |

儿童账户信息默认不可公开搜索。PDPC 指南强调儿童数据的最小化、年龄适配保护和默认不公开；详细实现应接受正式隐私评审，参考 [PDPC guidance](https://www.pdpc.gov.sg/guidelines-and-consultation/2024/03/advisory-guidelines-on-the-pdpa-for-childrens-personal-data-in-the-digital-environment)。

### 4.2 Planning

| Table | Purpose |
| --- | --- |
| goals | 学校/路径/课程/能力/申请目标与状态 |
| goal_requirements | 版本化进入条件和 evidence policy |
| decision_plans | 每次生成的结构化计划和状态 |
| plan_versions | immutable JSON snapshot、diff summary、生成原因 |
| plan_recommendations | 学校/路径推荐项和分层 |
| plan_risks | 风险、限制、紧迫度和状态 |
| gaps | requirement 与 current evidence 的差距 |
| bottlenecks | active/secondary bottleneck、排序解释和解除规则 |
| interventions | 7 天或阶段干预计划 |
| tasks | 学习/材料/探索/日历任务、负责人和完成证据 |
| decision_events | 用户采纳、否决、修改和原因 |

### 4.3 Learning

| Table | Purpose |
| --- | --- |
| curricula | 国家、阶段、科目、level、syllabus version |
| knowledge_nodes | topic/subtopic/skill 和 prerequisite graph |
| question_bank_items | 现有 PDF 导入与内容校验记录；仅作为内部 intake/curation 层，不直接面向学生 |
| questions | 稳定题目 identity |
| question_versions | stem/assets/answer/rubric/rights/publish state |
| question_curriculum_tags | question version × syllabus/knowledge node 的标签、权重、来源、置信度、审核人与版本 |
| question_difficulty_stats | 教研预估、置信度、cohort、样本量、实测 p-value/discrimination 与校准时间 |
| assessment_papers | 原始/自研整卷 identity、年级、科目、年份、版本、权利和总分 |
| paper_sections | section、instruction、顺序、分值与时间规则 |
| assessment_blueprints | 诊断/复测/阶段测评覆盖、难度和曝光规则 |
| assessment_forms | 一次可交付整卷/诊断的 immutable manifest、content hash 与 online/print mode |
| assessment_form_items | form 中的题目版本、section、顺序和分值 |
| learning_sessions | session type、目的、关联 bottleneck、状态 |
| attempts | 学生作答、耗时、提示、版本与提交状态 |
| grading_runs | scorer/model/rubric version、结构化结果、置信度 |
| grading_reviews | 人工复核、原始最终决定和错误标签 |
| grading_appeals | 学生/家庭申诉、二次复核、改分决定和影响范围 |
| mastery_states | student × knowledge node 的状态、区间、证据时间 |
| wrong_answer_items | 学生 × question version 的错误聚合、错因、状态和当前纠正策略 |
| wrong_answer_events | explained/practised/retested/resolved/reopened 的 append-only 证据 |
| review_schedule | 对错题/知识点的间隔复习到期与生成原因；不替代错题记录 |
| item_exposures | 学生已见题目、来源、模式和时间，用于未见真题选择 |
| print_artifacts | form manifest 对应 PDF、attempt code/QR、生成状态和回收状态 |
| question_generation_lineage | AI 题的 seed/template、目标标签、模型/prompt 版本与审核状态 |
| content_rights | 权利主体、许可、地域、期限和使用范围 |

当前状态（2026-08-19 本地快照）：已导入 3,147 个 `question_bank_items`，其中 884 个 `accepted`、2,263 个 `review`；已有 24 份 syllabus documents 和 781 个 chunks，但 `syllabus_question_matches = 0`。学习运行时只有 3 个 curricula、9 个 knowledge nodes 和 21 个 question versions。导入题库尚未成为可按知识点可靠分配的学习内容。

迁移原则：`question_bank_items` 通过经过审核的 adapter 映射到 stable `questions/question_versions`；历史 attempt 永远固定到不可变版本。不得让学习运行时直接读取“已导入但未完成标签与发布门禁”的记录。

### 4.4 Public Education Data

继续复用现有：`institutions`、`institution_profiles`、`admission_cutoffs`、`p1_registration`、CCA/NSG/SYF、大学 IGP、内容、日历、`raw_documents`、`crawl_runs`。家庭计划只引用 public data ID 和 snapshot/version，不复制来源文本到私有表。

## 5. Data Classification

| Class | Examples | Default handling |
| --- | --- | --- |
| Public | 学校资料、公开政策、cutoff | 公共读取；保留来源快照 |
| Account | email、登录、订阅 | 加密传输/静态；严格用途 |
| Child profile | 年龄、学校、成绩、兴趣、目标 | 私密；最小化；家庭授权 |
| Sensitive learning | 原始答案、手写图片、AI 反馈 | 私密；短保留/可删除；训练默认关闭 |
| Operational | logs、trace、rate limit | 去内容化优先；限制访问和期限 |
| Aggregated | 去标识化质量/产品指标 | 达到最小样本阈值后使用 |

不得把邮编、学校、年级、成绩组合当作“匿名数据”；组合后可能识别儿童。

## 6. Consent and Retention

### 6.1 Purpose-specific Consent

- 创建学生档案。
- 使用学习答案提供批改。
- 保存上传图片/OCR。
- 接收提醒。
- 将数据分享给受邀成员/教师。
- 使用去标识化样本改进模型或质量评估；默认关闭，不能和服务必需同意捆绑。

### 6.2 Proposed Retention Defaults

| Data | Default | User control |
| --- | --- | --- |
| Active profile/plan | 账户有效期间 | 导出、逐项编辑、删除家庭 |
| Answer text/structured attempt | 活动账户 + 12 months after inactivity | 可删除单次/全部；删除后重算 mastery |
| Raw answer image/audio | 90 days after grading | 可立即删除；可选择不保存 |
| AI prompt/response trace | 30–90 days, redacted | 仅质量/安全；不含无关档案 |
| Security/audit | 依据安全与合规策略 | 不能由普通 UI 删除；需去内容化 |
| Aggregated metrics | 去标识化后长期 | 达到阈值，禁止回连个人 |

最终期限需由 DPO/法律审查确认。

## 7. AI Orchestration

### 7.1 Model Roles

| Role | AI may do | AI may not do |
| --- | --- | --- |
| Intent parser | 将对话转成受限 profile/plan patch | 直接写数据库或增加 schema 外字段 |
| Planner narrator | 解释 Decision Plan 和 diff | 生成 cutoff、概率、日期、学校事实 |
| Tutor | 提示、讲解、提问、生成个性化反馈 | 在受限模式泄露答案或代写提交内容 |
| Rubric grader | 按已批准 rubric 提取证据和评分 | 更改 rubric、超范围题型自动计分 |
| Content assistant | 生成 draft 题、标签建议、相似题 | 自动发布或声称版权 |

Content assistant 生成的题必须保存 lineage 并明确标记 AI；只有通过答案可解性、唯一性、相似度、权利和教研审核后，才可成为普通练习。诊断、整卷和高影响复测默认使用已审核真题/自研题。

### 7.2 Tool Contract

工具示例：

- `get_student_context(student_id, allowed_fields)`
- `search_schools(filters, evidence_cutoff)`
- `compare_schools(ids, dimensions, cohort)`
- `calculate_plan(profile, goal, rule_version)`
- `get_active_bottleneck(student_id)`
- `start_learning_session(intervention_id)`
- `create_assessment_form(student_id, subject, mode, delivery)`
- `select_retest_items(student_id, wrong_answer_ids, source_policy)`
- `create_print_artifact(assessment_form_id)`
- `grade_attempt(attempt_id, rubric_version)`
- `propose_plan_patch(plan_id, patch)`

LLM 不持有数据库 credentials；所有工具执行 server-side auth 和 schema validation。

### 7.3 Structured Output and Guardrails

- 每个模型任务有 JSON Schema。
- 输出中的 institution/question/requirement ID 必须来自工具响应。
- 数值字段由工具锁定，narrator 只能引用。
- 计划 patch 使用 allowlist；身份、成绩和分享权限等高影响字段需要用户确认。
- 所有引用 evidence 有 snapshot/version 和 freshness 检查。
- Prompt injection 输入被视为数据；不能改变 system/tool policy。

## 8. Planning and Mastery Computation

### 8.1 Deterministic Planning

- 资格、日期、score system、cohort 规则：确定性规则。
- cutoff/IGP 历史趋势：统计计算，明确口径。
- reach/match/safe 或 on-track 状态：可解释规则；非录取概率。
- 未来概率模型：只有真实 outcome 数据、时间切分验证和校准后才能发布。

### 8.2 Mastery

- 初期使用透明的 evidence aggregation，不急于复杂黑箱 Knowledge Tracing。
- 保存后验区间/证据量，而非只保存一个百分比。
- AI 低置信度评分不进入 mastery。
- 同一题重复作答降低证据权重。
- syllabus version 改变时映射知识节点并标记迁移可信度。

## 9. API Surface

建议按资源组织：

```text
/api/v1/auth/*
/api/v1/families/*
/api/v1/students/*
/api/v1/goals/*
/api/v1/plans/*
/api/v1/schools/*
/api/v1/pathways/*
/api/v1/calendar/*
/api/v1/learning/sessions/*
/api/v1/learning/wrong-answers/*
/api/v1/learning/assessment-forms/*
/api/v1/learning/print-artifacts/*
/api/v1/attempts/*
/api/v1/grading/*
/api/v1/content-admin/*
/api/v1/ai/actions/*
```

- AI endpoint 不做万能 `/chat` 写操作；模型提出 action，业务 API 验证执行。
- 所有写操作带 idempotency key。
- 长任务返回 job ID/SSE 状态；前端显示阶段进度。
- API error 使用稳定 code，用户文案由本地化资源处理。

## 10. Observability and Evaluation

### 10.1 Operational

- request_id、family_id hash、student_id hash、plan_version、attempt_id、grading_run_id。
- 不将原始学生答案写入普通 application logs。
- 监控 auth failure、permission denial、plan error、grading latency、model failover、data freshness。

### 10.2 AI Evaluation

- Planning：事实引用、规则一致、限制保留、无虚构数值。
- Grading：human agreement、criterion evidence、boundary cases、appeal overturn。
- Tutor：提示阶梯、答案泄露、年龄适配、语言质量。
- Intent：patch 准确率、误改档案率、确认覆盖。
- 分年级、语言、科目和题型分别报告，不能只看总体平均。

## 11. Security and Privacy Acceptance

- 两个家庭使用同一 student/plan/attempt ID 的越权测试全部 403/404。
- 学生角色无法读取 parent-private notes、billing 和其他学生。
- Content reviewer 样本不含 email、地址、学校全名等非必要身份字段。
- 导出包含可理解的数据和用途；删除任务完成后自动验证资源/对象存储清理。
- Raw upload 使用短期 signed URL、病毒/文件类型检查和独立对象路径。
- 模型供应商不得默认使用学生内容训练；合同和配置需要上线前确认。
- 任何儿童数据泄露或错误公开触发停止相关功能、通知 DPO 和事故响应流程。

## 12. Migration from Current Product

1. 保留现有 public education tables 和 collector。
2. 将当前 `/api/v1/ai/psle-plan` 的 profile/request 扩展为持久化 student + plan resource。
3. 把浏览器内 plan history 迁移为 immutable `plan_versions`。
4. 将现有 evidence drawer 的 raw document 引用转成统一 evidence service。
5. 在不改变学校公共页面 URL 的前提下，增加可选 `student` 上下文。
6. 学习 schema 使用独立 migration namespace，避免污染采集事实表。
7. 移除家庭用户可见的 `/question-bank` route/navigation，把题库查询收口到内部 content service 与 ops 权限。
8. 为 884 个 accepted imports 回填 syllabus、primary knowledge node、difficulty、answer/rubric 与 rights；抽检通过后再映射为 published question versions。
9. 保留 2,263 个 review items 在内容修复队列，不允许被整卷、诊断、错题复测或 AI seed 选择。
10. 新增 paper/form、wrong-answer、exposure、print 和 generation-lineage 表；将当前 review schedule 迁移为“时间投影”而非错题事实源。
