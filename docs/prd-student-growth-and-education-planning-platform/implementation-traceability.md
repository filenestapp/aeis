# V1 开发追踪矩阵

状态：既有 V1 design approved；Learning Center V2 requirements in review，当前 Alpha learning foundation 仅可复用运行时
批准日期：2026-08-16  
适用原型：[V1 原型索引](../../design/prototypes/v1/README.md)  
状态契约：[V1 状态矩阵](../../design/prototypes/v1/state-matrix.md)

## 1. 当前代码基线

### 1.1 可直接复用

- Next.js 16.2.10、React 19、TypeScript 和现有公共站壳层。
- Go 1.24、Chi、pgx 和 PostgreSQL 16 的模块化单体基础。
- `institutions`、学校详情、P1、cutoff、CCA、NSG、SYF、Poly/University 统计、知识内容、日历、题卷文件等 001–019 公共数据迁移。
- `/api/v1/schools`、`/api/v1/content`、`/api/v1/calendar`、`/api/v1/stats` 和 `/api/v1/ai/psle-plan`。
- `/schools`、`/schools/[slug]`、`/pathways`、`/calendar`、`/knowledge`、`/news` 的公共页面、metadata、robots、sitemap 和 JSON-LD。
- 当前 PSLE planner 的确定性候选选择、reach/match/safe 分层、限制保留和版本界面。

### 1.2 已新增的产品基础

- 已实现有状态 JWT、家庭自动初始化、当前家庭、可切换家庭上下文、邀请/接受/撤销、按学生范围授权、学生档案、目的性同意、字段版本、当前学生偏好与审计资源。
- 已实现 P01 登录、受保护应用壳层和 P02 五步学生建档；私人路由使用服务端 PostgreSQL session 校验并统一 `noindex`。

### 1.3 仍需新增或重构

- P03 当前已保存 `student_id`、goal、plan version、recommendations 和 risks；preview/confirm 已有 API，瓶颈与诊断任务基础已接入 `/plan`。
- 当前已有学生今日页，将单一今日任务、首要瓶颈、学习证据、目标和下一里程碑连接起来；学校对比已支持公共并列、私有学生档案适配提示和家庭已保存比较。学习中心已有 P6 Mathematics/English/Science 壳层、session、attempt、评分、mastery 和 review schedule 基础，但 2026-08-19 实测发现诊断被 education goal 阻断、默认诊断仅 3 道 seed 题、结果页缺少逐题反馈、错题入口没有实际错题记录，且没有整卷或打印。
- 当前已有 curriculum、question version、learning session、attempt、grading、mastery snapshot、review queue 和 grading appeals；rubric 会生成低置信度结构化 proposal 供复核，评分申诉会保留原评分并在接受后重算 mastery。
- 当前已有前端组件测试、Go 规划/学生集成测试和 Playwright 公私边界、认证家庭生命周期、390/768/1440 布局 smoke 及公共页面与核心私有页面截图基线；更深的学习、规划细节页面视觉覆盖仍需按模块扩展。
- 公共 API 的缓存 header 目前统一应用；引入私人资源后必须拆分为 public cache 与 `private, no-store`。

### 1.4 Learning Center V2 现状边界

- 当前数据库有 3,147 个 `question_bank_items`（884 accepted、2,263 review），但 `syllabus_question_matches = 0`；导入内容尚未完成按大纲/知识点选题的发布门禁。
- 当前学习运行时仅有 3 个 curricula、9 个 knowledge nodes、21 个 question versions，尚未通过内容适配层使用导入真题。
- 现有家庭可见 `/question-bank` 与 API 必须收口到内部 `contentadmin`；Question Bank 不再是用户页面。
- V2 新增 paper/form、print artifact、wrong-answer lifecycle、item exposure、curriculum tags、difficulty stats 和 AI generation lineage。
- 设计和验收依据：[学习中心现状审查](learning-center-audit-2026-08-19.md) 与 [学习中心 V2 产品规格](learning-center.md)。

### 1.3 公开发现与注册转化重设计（下一开发边界）

- 首页、学校列表、学校详情和基础比较继续作为未登录可用的公开入口；公开事实、年度数据和基础比较不放登录墙后。
- 新的页面 PRD 见 [公开发现与注册转化 PRD](public-discovery-conversion-prd.md)，核心转化点是保存、跨设备继续和学生专属评估，而不是浏览基础信息。
- 匿名查询/比较只保留 URL 或会话级状态；学生档案、目标、瓶颈、计划和学习数据仍必须经过 family/student scope 授权。
- 公开页面需要服务端答案区块、稳定 canonical、JSON-LD、sitemap 和 GEO 可理解的定义/FAQ；视觉回归增强后置，现有基线保留。

## 2. 页面到实现的追踪矩阵

| ID | Route | 当前实现 | Next.js 目标模块 | Go API / domain | PostgreSQL 资源 | 关键状态 | 实现状态 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P01 | `/login` | 有状态 JWT 登录、验证和退出 | `app/(auth)/login` | `auth`, `session` | `users`, `auth_identities`, `auth_sessions`, `auth_challenges` | invalid link、rate limit、success | Implemented foundation |
| P02 | `/onboarding/students/new` | 五步服务端 checkpoint 建档与恢复 | `app/(app)/onboarding/students/new` | `family`, `student`, `consent` | `families`, `family_memberships`, `students`, `student_profile_fields`, `consents`, `user_family_preferences` | autosave checkpoint、unknown、resume、version conflict | Implemented foundation |
| P03 | `/plan` | 目标建立、持久化计划、版本读取和 reach/match/safe 结果已接入；详细 diff 操作待补 | `app/(app)/plan` | `planning` | `goals`, `decision_plans`, `plan_versions`, `plan_recommendations`, `plan_risks`, `decision_events` | S01、S04、version diff | Implemented foundation |
| P04 | `/student/today` | 学生今日页已将推荐练习/诊断/成长任务合并为一个可执行动作，并展示瓶颈解释、个人趋势、目标和下一里程碑 | `app/(app)/student/today` | `task`, `learning` | `tasks`, `learning_sessions`, `review_schedule` | no task、overdue、complete | Implemented foundation |
| P05 | `/plan/bottlenecks/[id]` | `/plan` 内嵌首要瓶颈、干预计划和任务状态；独立详情页待补 | `app/(app)/plan/bottlenecks/[id]` | `growth`, `learning` | `gaps`, `bottlenecks`, `interventions`, `tasks` | insufficient evidence、reassessment、resolved | Implemented foundation |
| P06 | `/schools` | 公共列表和基础查询已存在 | 保留 route，新增学生上下文与响应式筛选 | `school`, `discovery` | 复用 public tables；新增 `saved_schools` | S02、partial、retry | Partial |
| P07 | `/schools/[slug]` | 完整公共详情已存在 | 保留 route，按批准原型重组模块和 filter | `school` | 复用 public tables；新增 `family_school_notes` | S03、404、局部失败 | Partial |
| P08 | `/compare` | 支持 URL 选择两到三所学校，并列比较基本资料、录取参考、P1、CCA 和学校层级表现；登录后才读取当前学生阶段、目标、PSLE 估算和瓶颈做方向性解释；家庭可保存、打开和删除比较；缺失数据明确显示 | `app/compare` + `student-comparison-context` + `saved-comparison-list` | `comparison`, `student`, `growth`, `planning` | 复用 public tables；`saved_comparisons` | 少于两校、未登录、无档案、缺失数据、删除失败 | Implemented foundation |
| P09 | `/pathways` | PSLE 六校规划工作台已存在 | 拆分公共路径探索与私人计划操作 | `pathway`, `planning` | `pathway_rule_sets`, `pathway_nodes`, `goal_requirements` | rule missing、blocked、alternative | Partial |
| P10 | `/timeline` | `/calendar` 只有公共事件 | `app/(app)/timeline`；保留 `/calendar` SEO 页 | `calendar`, `notification` | 复用 `academic_calendar_events`；新增 `family_events`, `notification_preferences`, `date_change_events` | empty、date changed、permission denied | Partial |
| P11 | `/learn` | Alpha 壳层、科目 tabs、seed 诊断、mastery 与 review schedule；实测存在 goal 前置、raw key、中英混排、无整卷/打印/真实错题库 | `app/(app)/learn` | `learning`, `mastery`, `assessment`, `wronganswer`, `analytics` | 现有 learning tables；目标新增 paper/form、wrong answers、exposures、print artifacts | no grade、no content、due wrong answers、resume、print failure | Foundation only; V2 redesign required |
| P12 | `/learn/session/[id]` | 独立可恢复会话路由；按题导航、自动保存草稿、提示阶梯、标记检查、幂等提交，并保留学习证据边界 | `app/learn/session/[id]` | `learning`, `attempt` | `learning_sessions`, `learning_attempts`, `grading_runs`, `idempotency_keys` | S05、resume、duplicate submit | Implemented; independent route and recovery UI live |
| P13 | `/learn/session/[id]/feedback` | 独立 feedback route 有评分/复核基础，但首页诊断完成态只显示总分和规划出口，未形成统一逐题结果与错题入库体验 | `app/learn/session/[id]/feedback` + `learning-feedback` | `grading`, `review`, `learning`, `wronganswer` | `grading_runs`, `grading_reviews`, `grading_appeals`, `mastery_evidence`, target `wrong_answer_items/events` | grading pending、low confidence、appeal、wrong-answer created、retest | Partial; result surfaces must converge |
| P14 | `/account/family` | 家庭成员、邀请链接、指定学生 scope、撤销、家庭切换、结构化导出、学生/家庭删除 job、提醒偏好和通知投递记录已接入；接受邀请页 `/invite/accept` 会校验登录邮箱并自动切换家庭 | `app/(app)/account/family` + `invite/accept` | `family`, `privacy`, `notifications` | `family_memberships`, `family_invitations`, `data_jobs`, `notification_preferences`, `notification_deliveries`, `users.current_family_id`, `audit_events` | invite expired、email mismatch、permission、revoked、export、delete、preference scope、queued/retry/sent/blocked | Implemented foundation |
| P15 | `/account/subscription` | 已完成权益边界与家庭角色说明；真实订阅状态、套餐、试用、用量和支付动作仍待 billing adapter | `app/(app)/account/subscription` | `entitlement`, `billing adapter` | `subscriptions`, `entitlements`, `billing_events` | pending、failed、expired、renewed | UI foundation |
| P16 | `/ops/content` | 无 | `app/(ops)/ops/content`，最小 1024 px | `contentadmin`, `grading review` | `questions`, `question_versions`, `content_rights`, `grading_reviews` | empty queue、rights expired、publish blocked | Not started; content administration remains separate from family review |

Deprecated user surface：`/question-bank` 与家庭可调用 `/api/v1/question-bank` 不再属于产品 IA；完成内部运营台和 selection service 后移除或改为 ops-only。

## 3. 后端模块边界

首期保持一个 Go 服务，但禁止继续把全部 handler 堆入 `internal/httpapi/api.go`：

```text
api/internal/
  platform/       database, clock, identifiers, errors, idempotency
  auth/           identities, sessions, challenges, middleware
  family/         families, memberships, invitations, consents
  student/        profiles, field provenance, enrolments
  school/         public queries, discovery, comparison
  planning/       goals, plan versions, rules, recommendations, diffs
  calendar/       official events, family events, watchtower
  growth/         requirements, gaps, bottlenecks, interventions, tasks
  learning/       curriculum, sessions, attempts, mastery, reviews
  grading/        deterministic graders, rubric runs, confidence gates
  contentadmin/   questions, rights, review and publishing
```

- 私有资源的 repository 查询必须以 `family_id` 或 `student_id` 为授权边界。
- 所有写接口接收 `Idempotency-Key`；重复请求返回第一次操作的结果。
- API errors 使用稳定的 English code，例如 `PLAN_SERVICE_UNAVAILABLE`；中文和英文用户文案只放在 localization resources。
- public endpoint 可以使用短缓存；auth、family、student、plan、attempt、grading、billing 一律 `private, no-store`。
- 原始数据来源、文档 ID 和采集站点仅保留在后端 provenance；用户页面不展示来源站点列表。

## 4. 数据迁移序列

| Migration | Scope | 关键约束 |
| --- | --- | --- |
| `020_identity_family.sql` | users、auth identities、sessions、families、memberships、invitations | email 正规化；session 可撤销；family role check |
| `021_student_profile_privacy.sql` | students、profile fields、enrolments、consents、notification preferences | 字段来源、可见性和版本不可丢失 |
| `022_planning_domain.sql` | goals、requirements、plans、versions、recommendations、risks、events | plan version immutable；public snapshot 可追踪 |
| `023_growth_tasks.sql` | gaps、bottlenecks、interventions、tasks、task evidence | 同时只允许一个 active primary bottleneck |
| `024_platform_safety.sql` | idempotency keys、audit events、data jobs | payload hash；敏感内容不得进入普通日志 |
| `025_learning_content.sql` | curricula、knowledge nodes、questions、versions、rights | 未满足 rights/发布状态的题目不可分配；历史题目指向 immutable version |
| `026_learning_runtime.sql` | sessions、attempts、grading runs、mastery evidence | 低置信度或未作答结果不可成为确认型 mastery evidence |
| `027_learning_mastery_adaptation.sql` | mastery snapshots、review schedule、Alpha practice items | secure 需要重复确认型证据；复习排程必须保留 due time |
| `028_grading_review_queue.sql` | grading reviews、review claims、final rubric scores | 每个 grading run 至多一个 review；家庭边界、分数上限和 resolved 状态由数据库约束保护 |
| `029_grading_appeals.sql` | grading appeals、申诉接手和二次复核决定 | 每个 grading review 至多一个 appeal；接受申诉后的分数仍受题目满分约束 |
| `030_learning_english_science.sql` | P6 English/Science Alpha curricula、knowledge nodes、diagnostic/practice/rubric items and content rights | Subject content is platform-owned seed data; all items reuse the existing publish, rights and mastery gates |
| `031_review_schedule_events.sql` | append-only review started/completed/snoozed events | Historical due time and outcome metadata remain available after the current schedule projection is recalculated |
| `032_grading_provider_events.sql` | privacy-safe provider rollout audit status, latency and coarse error code | No student answer or raw provider payload is stored; provider proposals remain review-required and mastery-ineligible |
| `033_saved_comparisons.sql` | family-scoped ordered saved school comparisons with optional student linkage | Comparison stores only school slugs, title and family/student ownership; public school facts remain canonical |
| `034_family_collaboration.sql` | selectable family context, pending invitation uniqueness and family membership indexes | Invitation acceptance selects the invited family; membership scope remains the authorization boundary |
| `035_family_data_jobs.sql` | privacy jobs remain traceable when a family is scrubbed | `data_jobs.family_id` is nullable with `ON DELETE SET NULL`; family deletion keeps a tombstone and required audit/job records |
| `036_notification_deliveries.sql` | deduplicated notification outbox and delivery lifecycle | per-user/channel dedupe; queued/sending/retry_wait/sent/failed/blocked states; stale-lock recovery and student/family deletion cleanup |
| `045_sgexam_question_bank.sql`–`047_question_source_layout.sql` | SGExam import、质量与来源布局 | 仅内部 intake；accepted 不等于 publishable |
| `048_moe_syllabus.sql`–`049_syllabus_grade_analysis.sql` | syllabus documents/chunks、题目候选匹配与年级分析 | 当前 question matches 需对新导入语料回填；自动匹配不得直接发布 |
| Proposed Learning Center V2 migrations | paper/form、curriculum tags、difficulty、wrong answers、exposures、print、AI lineage | immutable form/version；grade/syllabus/rights/reviewer gates；append-only correction evidence |
| `rubric-evaluation-set.md` | frozen engineering fixture and provider canary release gates | Guards score bounds, evidence requirements, stable cohort decisions and human-review gating; does not replace academic approval |
| `030_entitlements.sql` | subscriptions、entitlements、billing events | billing provider event 唯一；到期不删学习数据 |

迁移先定义向前兼容和回滚影响，再写 SQL；001–019 的公共数据表不重建、不改历史来源。

## 5. 前端边界与 SEO/GEO

- Public：学校列表/详情、基础对比、公共路径、公开日历、知识内容；保留 canonical、structured data、sitemap 和可抓取正文。
- Private：规划、学生首页、学习、家庭、订阅；认证保护，metadata `noindex`，不进入 sitemap。
- Shared：学校详情等公共页可以接收可选学生上下文，但 SSR 公共正文不得包含儿童信息，也不得被共享缓存污染；P08 的学生适配提示采用客户端私有请求，未登录状态只显示登录入口。
- Mobile：P01–P15 以 390 × 844 原型为最小交互基线；P16 只在 ≥1024 px 可操作。
- Localization：新增用户文案进入 `zh-SG` / `en-SG` resources；组件、log、error code 和测试描述使用 English。

## 6. 测试追踪

| Layer | 首期必须覆盖 |
| --- | --- |
| Migration | 020–024 clean apply；重复 apply；约束；从 019 升级 |
| Go unit | role policy、plan diff、idempotency、unknown fields、cache policy |
| Go integration | family A 无法读取 family B；邀请邮箱绑定、scope 过滤、成员撤销立即失效；session revoke；计划刷新恢复；重复 patch 只产生一个 version |
| Web component | student switch、autosave、S01、S04、permission 与 entitlement 文案 |
| E2E | 登录 → 建学生档案 → 进入规划 → 保存通知偏好 → 读取家庭通知；规划目标、版本 diff 和认证流程的更深路径继续扩展 |
| Accessibility | 390 px、keyboard、focus、screen reader、200% zoom、reduced motion |
| SEO | public 页面 index；private 页面 noindex；sitemap 不含学生或计划 URL |

## 7. 开发状态规则

- `Approved for development` 只表示设计和状态契约已批准，不表示代码已完成。
- 每个 story 开始时引用页面 ID、原型文件和状态行；完成时记录代码、测试和运行验证。
- 如果实现需要改变主要信息层级、操作顺序、权限或恢复行为，先更新原型与本矩阵，不得静默偏离。
