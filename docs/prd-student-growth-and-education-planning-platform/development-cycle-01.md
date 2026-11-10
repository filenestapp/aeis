# Development Cycle 01：身份、学生档案与可恢复规划

状态：In progress  
建议周期：3 个 Sprint，共 6 周  
产品结果：一个 P6 家庭能够安全登录、建立学生档案、生成并保存第一版规划，刷新或换设备后仍可恢复。

实施进度见 [sprint-01-implementation-status.md](sprint-01-implementation-status.md) 与 [sprint-02-implementation-status.md](sprint-02-implementation-status.md)。

## 1. Cycle Scope

本周期实现 P01、P02、P03 的第一条真实闭环，并建立后续 P04–P16 必需的权限、审计、幂等和应用壳层。P06、P07、P09 的现有公共能力继续运行，但暂不做全面视觉重构；学习中心只定义接口边界，不在本周期提前实现假数据页面。

### Completion journey

```text
P01 登录
  → 创建或进入家庭
  → P02 建立学生档案
  → 创建 PSLE 目标
  → 调用现有确定性规划器
  → P03 保存 Plan V1
  → 修改一个条件并预览 diff
  → 确认 Plan V2
  → 刷新/换设备恢复学生与版本
```

## 2. Sprint 1 — Platform and Identity Foundation

目标：建立安全的私人资源边界和可运行的登录骨架。

| ID | Work item | Owner | Estimate | Depends on | Acceptance |
| --- | --- | --- | --- | --- | --- |
| ARCH-001 | 将 Go handler 拆为 platform/auth/family/student/planning package 骨架 | Backend | 2d | — | 现有 public API 行为不变；package dependency 无循环 |
| DB-020 | 新增 identity/family migration | Backend | 2d | ARCH-001 | clean apply、019 upgrade、role/status 约束测试通过 |
| DB-024A | 新增 idempotency、audit、data job 基础表 | Backend | 1.5d | DB-020 | key + actor + operation 唯一；audit append-only |
| API-CORE-001 | 稳定 error envelope、request ID、public/private cache policy | Backend | 2d | ARCH-001 | 私人响应 `private, no-store`；错误有稳定 code；无 PII log |
| AUTH-001 | auth provider adapter、email challenge 和本地开发登录 | Backend | 3d | DB-020 | challenge 单次使用、过期、限流；不泄露账号是否存在 |
| AUTH-002 | HttpOnly 有状态 JWT、CSRF、logout、session revoke middleware | Backend | 3d | AUTH-001 | JWT signature/claims 与 PostgreSQL `sid/jti` 状态同时有效；logout/revoke 后旧 JWT 不可访问私人资源 |
| WEB-SHELL-001 | 建立 `(public)`、`(auth)`、`(app)` route groups 与批准的响应式壳层 | Frontend | 3d | — | public header 不回归；private shell 390/1440 均匹配原型结构 |
| WEB-P01-001 | 实现 P01 登录核心态与 invalid/rate-limit/success 状态 | Frontend | 2d | AUTH-001, WEB-SHELL-001 | keyboard、focus、错误不丢邮箱；文案来自 localization resource |
| TEST-FOUND-001 | Go integration test harness + Web test/E2E 基础 | QA + Engineering | 2d | ARCH-001, WEB-SHELL-001 | CI 可运行 migration、Go integration、component 和一条 E2E smoke |
| OBS-001 | structured logs、request correlation、auth metrics | Backend | 1d | API-CORE-001 | log 不含 email、token 或学生字段；失败按稳定 code 聚合 |

Sprint 1 exit gate：可在 local/staging 完成登录、退出和 session revoke；私人测试路由不能被未登录用户或另一 session 访问。

## 3. Sprint 2 — Family and Student Profile

目标：让系统可靠地知道“谁在使用、为哪个学生规划”。

| ID | Work item | Owner | Estimate | Depends on | Acceptance |
| --- | --- | --- | --- | --- | --- |
| DB-021 | students、profile fields、enrolments、consents、preferences | Backend | 2.5d | DB-020 | unknown 为 null + status；字段保存 source、visibility、confirmed_at |
| FAMILY-001 | family create/read、membership 和 current family | Backend | 2d | AUTH-002, DB-021 | owner 自动创建；所有查询执行 membership check |
| FAMILY-002 | invitation/revoke contract | Backend | 2d | FAMILY-001 | 邀请有 scope/expiry；revoke 立即失效并有 audit |
| STUDENT-001 | student CRUD 与最小档案字段 API | Backend | 3d | FAMILY-001, DB-021 | 仅四个必填维度也能保存；越权返回 404/403 |
| STUDENT-002 | versioned profile field patch 和 provenance | Backend | 2d | STUDENT-001 | 修改不覆盖历史；请求可幂等重放 |
| WEB-P02-001 | P02 分步 onboarding、autosave、resume | Frontend | 4d | STUDENT-001, WEB-SHELL-001 | 390/1440；未知不预填；刷新回到最后完整步骤 |
| WEB-CONTEXT-001 | 当前学生选择器与 server-backed context | Frontend | 2d | STUDENT-001 | 切换学生后 cache key、页面和 AI context 同步切换 |
| PRIVACY-001 | consent capture、private metadata 和 sitemap exclusion | Full stack | 2d | DB-021, WEB-P02-001 | private route `noindex`; sitemap 不含 family/student URL |
| TEST-FAMILY-001 | 两家庭 IDOR、撤权、autosave 和多学生测试 | QA + Backend | 2.5d | FAMILY-002, WEB-P02-001 | Must 场景全部自动化通过 |

Sprint 2 exit gate：家长可创建两个学生并安全切换；刷新后档案恢复；家庭 A 无法读取家庭 B 的任何学生 ID。

## 4. Sprint 3 — Persistent PSLE Planning

目标：把现有无状态规划器升级为 immutable、可恢复、可解释的计划资源。

| ID | Work item | Owner | Estimate | Depends on | Acceptance |
| --- | --- | --- | --- | --- | --- |
| DB-022 | goals、requirements、plans、versions、recommendations、risks、events | Backend | 3d | DB-021 | version snapshot immutable；student/family FK 和 rule version 完整 |
| PLAN-001 | `POST /students/{id}/goals` 与 goal state API | Backend | 2d | DB-022, STUDENT-001 | 无目标与未知证据不生成假数值；写入幂等 |
| PLAN-002 | `POST /students/{id}/plans` 包装现有 PSLE planner | Backend | 3d | PLAN-001 | 复用确定性推荐；保存 public snapshot IDs、limitations 和 data_as_of |
| PLAN-003 | `POST /plans/{id}/versions:preview` + confirm | Backend | 3d | PLAN-002 | preview 不写正式版本；confirm 只创建一个 immutable version |
| PLAN-004 | `GET /students/{id}/plan`、version list 和 diff | Backend | 2d | PLAN-003 | 刷新/换设备恢复；diff 包含新增、移除、分层、条件和限制 |
| WEB-P03-001 | P03 家长规划首页核心态 | Frontend | 4d | PLAN-002, WEB-CONTEXT-001 | 结论、首要限制、下一步同屏；不显示录取概率 |
| WEB-P03-002 | S01 无目标、S04 服务失败与 cached read-only | Frontend | 2d | WEB-P03-001, PLAN-004 | 失败保留上一版本和待处理 patch；重试不重复写入 |
| WEB-PLAN-DIFF-001 | steering → preview diff → confirm | Frontend | 3d | PLAN-003 | 不静默改写；清楚显示未应用表达和保存结果 |
| MIGRATE-PLAN-001 | 将当前浏览器内规划迁移到 server resource | Full stack | 2d | PLAN-004 | 旧 `/pathways` 公共体验不破坏；登录后可选择保存到学生 |
| TEST-PLAN-001 | plan persistence、idempotency、insufficient candidates、no probability | QA + Backend | 3d | PLAN-004, WEB-P03-002 | 刷新恢复、重复 confirm、422 partial、限制保留全部通过 |
| ANALYTICS-001 | onboarding/plan funnel events | Product + Engineering | 1d | WEB-P03-001 | 不发送成绩、邮编、学生名；事件可计算 activation funnel |

Sprint 3 exit gate：测试家庭完成整条 completion journey；Plan V1/V2 可恢复、可比较、可审计，失败不会丢失上一结果或重复创建版本。

## 5. API Contract Set for Cycle 01

```text
POST   /api/v1/auth/challenges
POST   /api/v1/auth/challenges/verify
POST   /api/v1/auth/logout
GET    /api/v1/session

POST   /api/v1/families
GET    /api/v1/families
GET    /api/v1/families/current
PUT    /api/v1/families/current
POST   /api/v1/families/{familyId}/invitations
GET    /api/v1/families/{familyId}/invitations
DELETE /api/v1/families/{familyId}/invitations/{invitationId}
GET    /api/v1/families/{familyId}/members
DELETE /api/v1/families/{familyId}/members/{membershipId}
GET    /api/v1/families/{familyId}/notification-preferences
PUT    /api/v1/families/{familyId}/notification-preferences
GET    /api/v1/families/{familyId}/notifications
POST   /api/v1/invitations/{token}/accept
GET    /api/v1/families/{familyId}/data-jobs
POST   /api/v1/families/{familyId}/data-jobs
GET    /api/v1/families/{familyId}/data-jobs/{jobId}
GET    /api/v1/data-jobs/{jobId}

POST   /api/v1/students
GET    /api/v1/students
GET    /api/v1/students/{studentId}
PATCH  /api/v1/students/{studentId}/profile

POST   /api/v1/students/{studentId}/goals
POST   /api/v1/students/{studentId}/plans
GET    /api/v1/students/{studentId}/plan
GET    /api/v1/plans/{planId}/versions
POST   /api/v1/plans/{planId}/versions:preview
POST   /api/v1/plans/{planId}/versions:confirm
```

所有 POST/PATCH/DELETE 请求必须包含 `Idempotency-Key`。响应包含 `requestId`；私人响应不可进入共享缓存。

## 6. Definition of Done

- Story 引用 P01/P02/P03 原型和对应状态矩阵行。
- Next.js implementation 在 1440、768、390 三个视口完成视觉与交互 QA。
- Go unit/integration、Web component、E2E、accessibility 和 SEO/noindex 测试通过。
- 两家庭 IDOR、session revoke、重复提交、断网/恢复和 S04 cached state 有自动化覆盖。
- 所有新增用户文案来自 `zh-SG` / `en-SG` localization resources；code、log、error code 和测试描述使用 English。
- 实现结论分别标记 code complete、tests passed、local runtime verified；不得将 build success 当作上线验证。

## 7. Known Decisions Before Production

这些事项不阻止本地骨架开发，但必须按以下时间解决：

- 生产 auth/email/OIDC provider 在 Sprint 1 结束前确定，数据地区在任何真实儿童数据进入环境前确定。
- 未成年人最低独立登录年龄和家长同意版本。
- notification outbox 已落地本地 worker、去重和有限重试；生产 provider 可观测性、sender-domain 验证和 delivery smoke test 仍需在上线前完成。
- 对象存储、加密和删除验证方案。
- billing provider 与正式价格；P15 原型中的价格仍保持“待上线确认”。
