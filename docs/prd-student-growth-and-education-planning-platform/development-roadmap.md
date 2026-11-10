# 开发计划与发布路线图

V1 实际代码映射见 [implementation-traceability.md](implementation-traceability.md)；首个六周开发周期见 [development-cycle-01.md](development-cycle-01.md)。Cycle 01 把原 Phase 0 的工程基础与 Phase 1 前半段合并，因此其六周执行基线优先于下方早期的 4–5 周粗估。

## 1. Delivery Strategy

完整产品应按“公开价值 → 注册关系 → 纵向闭环”交付，而不是先把七个导航页面全部做成只读页面。第一条公开闭环必须让一个未登录用户完成：

```text
搜索进入 → 学校详情 → 两到三校比较 → 分享或保存意图
```

第一条私有闭环必须让一个真实 P6 学生完成：

```text
建档 → 目标 → 学校/路径方案 → 首要瓶颈 → Math/English 练习 → AI 批改 → 复测 → 计划更新
```

### 1.1 Recommended Team

| Role | FTE | Responsibilities |
| --- | --- | --- |
| Product Lead | 1 | PRD、阶段规则、用户研究、验收 |
| Product Designer | 1 | 家长/学生流程、设计系统、可用性测试 |
| Frontend Engineer | 1–2 | Next.js、响应式、图表、学习交互、accessibility |
| Backend Engineer | 2 | Go、auth、规划/学习服务、PostgreSQL、jobs |
| AI/ML Engineer | 1 | grading、eval、intent、model routing、guardrails |
| Academic/Content Lead | 1 | syllabus、题库、rubric、质量门槛 |
| QA/Automation | 0.5–1 | E2E、权限、AI regression、移动端 |
| Data/Platform | 0.5 | collectors、freshness、observability、analytics |
| Privacy/Security Advisor | part-time | DPIA、同意、数据保留、incident review |

推荐团队预计 **26–32 周**到 Public Beta。若只有 4–5 人，合理预期为 **36–44 周**，主要瓶颈是题库/教研与 AI 批改验证，不是页面开发。

## 2. Workstreams

| Workstream | Owner | Runs in parallel with |
| --- | --- | --- |
| A. Identity and student data | Backend + Frontend | Content foundation |
| B. Planning product | Product + Backend + Frontend | Identity after contracts |
| C. Academic content | Academic Lead | All engineering phases |
| D. Learning runtime | Backend + Frontend | Grading evaluation |
| E. AI and evaluation | AI + Academic + QA | Learning runtime |
| F. Privacy/security/operations | Platform + Advisor | Every phase |
| G. Analytics and user research | Product + Data | Every release |

## 3. Phase Plan

### Phase 0 — Product, Content and Safety Foundation

Duration：3 weeks  
Goal：解决会改变架构或阻止上线的问题，不写大量页面。

Deliverables：

- 将已确认的 P5/P6 首发人群和 B2C 家庭订阅边界转成 onboarding、权限、免费/付费能力矩阵。
- 完成 8–12 个家庭访谈和 5 个学生任务测试；验证目标—瓶颈—学习连接是否可理解。
- 按“自研核心诊断题 + 采购授权练习库”执行内容计划，并取得 Math Alpha 授权内容的权利证明。
- 形成 PSLE Math taxonomy、首个 diagnostic blueprint、rubric 与 misconception taxonomy。
- 数据保护影响评估草案、数据清单、purpose/consent 和 retention 决策。
- 选定模型供应商与数据使用条款；确定无训练、region、retention 和 fallback。
- API contracts、database migrations、event schema 和 feature flags 设计。

Exit gates：

- 自研诊断题范围、授权练习库供应商 shortlist 与 Math Alpha 内容供给明确。
- 未成年人授权、默认私密和删除流程获得 privacy owner 同意。
- 产品/教研共同批准 Math diagnostic blueprint。
- 架构评审确认模块化单体和数据库边界。

### Phase 1 — Identity, Family and Persistent Planning

Duration：4–5 weeks  
Goal：让系统真的“知道是谁”，并把现有规划原型变成可恢复产品。

Epics：

- AUTH-1：注册、登录、会话、恢复、安全事件。
- FAMILY-1：family、membership、invite、revoke。
- PROFILE-1：student profile、字段来源/可见性、当前学生切换。
- CONSENT-1：目的化同意、隐私说明、导出/删除 job 骨架。
- PLAN-1：goals、decision_plans、plan_versions、decision_events 持久化。
- PLAN-2：迁移现有 PSLE Agent 到 student/goal context。
- SHELL-1：统一导航、用户菜单、家长/学生模式和全局 AI 输入。
- OBS-1：audit、trace、structured errors、Sentry/日志策略。

Exit gates：

- 两个家庭的越权自动化测试全部通过。
- 页面刷新/换设备后可恢复学生和计划版本。
- 家长邀请、撤销后权限实时生效。
- 删除测试账户能清除 profile/plan/objects 并生成可验证记录。

### Phase 2 — Complete Planning Suite

Duration：3–4 weeks  
Goal：先让未登录用户完成公开研究，再把高意图行为自然转为家庭关系。

本阶段以 [公开发现与注册转化 PRD](public-discovery-conversion-prd.md) 为唯一产品契约，优先级高于视觉回归增强。

Epics：

- PUBLIC-HOME-1：公开任务优先首页、阶段专题入口、答案区块和 SEO/GEO 结构化内容。
- PUBLIC-DISCOVERY-1：无需登录的学校搜索、筛选、分页、地图/列表和无结果解释。
- PUBLIC-SCHOOL-1：公开学校详情的稳定事实、年度数据、类别筛选和缺失状态。
- PUBLIC-COMPARE-1：匿名 2–3 校比较、分享 URL、年份/口径对齐和公开摘要。
- CONVERSION-1：保存、跨设备继续、学生专属评估的渐进式注册提示和上下文恢复。
- SEO-GEO-1：metadata、canonical、JSON-LD、sitemap、专题页和内部链接。
- ANALYTICS-PUBLIC-1：公开查询、比较、提示、注册和首个计划激活事件。

Exit gates：

- 未登录用户能够完成搜索、详情、2–3 校比较和分享，不被登录墙阻塞。
- 保存或个性化动作触发注册，注册完成后恢复原查询和学校选择。
- 公开核心页面可在禁用 JavaScript 时读取主要答案；私有数据不进入公共 HTML、URL 或缓存。
- SEO/GEO 和公开转化漏斗建立基线，不能只以注册点击数判断成功。
- 视觉回归基线保留但不作为本阶段新增开发阻塞；页面结构冻结后单独补齐。

### Phase 3 — Complete Planning Suite

Duration：5–6 weeks  
Goal：在公开发现基础上完成登录后的“我的规划、升学路径、时间表”和学生上下文解释。

Epics：

- DISCOVERY-2：登录后的学生上下文搜索结果和无结果解释。
- SCHOOL-2：学校详情的学生目标关联、图表与适配解释。
- COMPARE-2：公开比较结果接入学生目标、家庭保存和计划操作。
- PATH-1：cohort/versioned pathway graph；P6 → Secondary 首发。
- CAL-1：official + plan + family event；Asia/Singapore。
- CAL-2：站内提醒、日期变更 Watchtower。
- PLAN-3：家庭首页、学生首页、周回顾和 version diff。

Exit gates：

- 新用户可在 10 分钟内建立档案并生成/保存第一版计划。
- 三校对比不会混合不同 score system/year/affiliation。
- 所有官方日期有版本和 data freshness；变更能触发通知记录。
- 桌面 1440、平板 768、移动 390 的核心流程通过可用性和 accessibility QA。

### Phase 4 — Math Learning Alpha

Duration：7–8 weeks  
Goal：建立第一条“年级适配 → 诊断/整卷 → 逐题反馈 → 错题 → 真题复测”的学业闭环。

Epics：

- CONTENT-1：curriculum、knowledge graph、question/version/rights、syllabus tags 和 difficulty schema。
- CONTENT-2：内部 author/review/import/tag/publish console；移除家庭用户题库入口。
- CONTENT-3：优先审核并标注当前 884 道 accepted imports；2,263 道 review items 保持不可分配。
- ASSESS-1：Math diagnostic blueprint、whole-paper/form assembly、attempt runtime；诊断不依赖规划目标。
- ASSESS-2：online/print 共享 immutable form manifest，打印结果手工确认回收。
- GRADE-1：normalized exact/numeric/symbolic grading。
- GRADE-2：Math process rubric grader + review queue。
- LEARN-1：student learning home、grade hard filter、session、autosave、完整逐题 feedback。
- WRONG-1：一级错题库、错误生命周期、错因、讲解、到期和复测。
- RETEST-1：未见真题优先的选题、exposure history 与 selection reason。
- MASTERY-1：透明 evidence aggregation、状态区间、wrong-answer-aware review scheduler。
- BOTTLENECK-1：gap、bottleneck、intervention、7-day plan。
- APPEAL-1：学生申诉、人工复核和 grade correction cascade。

Alpha scope：内部 + 20–30 个家庭；开放题 100% 抽检或按高比例抽检。

Exit gates：

- 用户导航、公开站和家庭 API 不暴露 Question Bank；内部 route 通过 ops 权限和 noindex 验证。
- Published Math items 100% 通过 rights/rubric/reviewer/syllabus/difficulty 校验。
- 跨年级分配 = 0；无教育目标的 P6 学生可完成诊断。
- Online/print form parity 100%；纸面结果未确认不得进入 mastery。
- 错误 attempt 创建完整错题记录 = 100%；看解析不会直接标记解决。
- 客观题回归集 agreement ≥99.5%。
- 过程题达到教研批准的 criterion agreement，边界分数进入人工复核。
- 断网、刷新和重复提交不丢答案、不重复计分。
- 至少 70% 测试用户能解释“为什么今天做这组题”。

### Phase 5 — English, Adaptive Practice and Family Loop

Duration：6–7 weeks  
Goal：证明框架能跨科目，并让家长/学生形成每周闭环。

Epics：

- ENGLISH-1：grammar/comprehension taxonomy 和 objective grading。
- ENGLISH-2：short-answer rubric；writing feedback 只建议，满足门槛后再计分。
- TUTOR-1：hint ladder、learn/practice/reassessment/exam modes。
- ADAPT-1：基于年级、知识点、难度、错题、mastery、遗忘、曝光和时间预算的题目选择。
- VARIANT-1：AI 举一返三 draft、lineage、答案验证、教研审核和真题/AI 明示。
- REPORT-1：学生进步报告、家长支持摘要、weekly review。
- BOTTLENECK-2：跨学科排序、非学业任务和解除条件。
- NOTIFY-1：邮件/推送 opt-in，提醒频率和 quiet hours。

Closed Beta：100–300 个家庭。

Exit gates：

- English 受支持题型达到各自 grading 门槛。
- 低置信度评分不进入 mastery 的线上检查为 100%。
- 计划激活率、学习完成率和申诉改分率达到 Beta guardrail。
- 学生压力/负担访谈没有出现系统性负面模式；可调整每日负荷。

### Phase 6 — Closed-loop Public Beta

Duration：5–6 weeks  
Goal：完善运营、订阅、可靠性和公开发布能力。

Epics：

- BILLING-1：B2C 家庭订阅的套餐、试用、用量、失败恢复和家庭 entitlement。
- OPS-1：客服工单、临时授权、AI trace、内容下线和事故操作手册。
- PRIVACY-2：完整导出/删除、consent withdrawal、DPO 流程。
- RELIABILITY-1：队列、重试、幂等、备份恢复、load test。
- EVAL-2：线上抽样、偏差切片、model/rubric canary。
- SEO/GEO-2：扩展公开学校/路径/知识页面；私人计划绝不被索引。
- ONBOARD-2：基于 Alpha/Beta 数据优化首次价值路径。

Exit gates：

- 99.9% 可用性目标所需监控、on-call 和恢复演练完成。
- P0 权限/隐私/答案丢失问题为 0；P1 有明确处置。
- 所有 AI 题型有 owner、质量仪表盘、回滚开关。
- 客服能使用审计信息解决批改申诉和计划数据问题。

### Phase 7 — Expansion

按已验证需求和内容能力选择，不并行全做：

1. Science。
2. Mother Tongue 按语言扩展。
3. AEIS English/Math。
4. Secondary Full SBB/SEC/PSE 路径与 G1/G2/G3 科目。
5. DSA 作品集/CCA 证据闭环。
6. JC/Poly/ITE → University/Career 的专业与课程能力地图。

每个新场景复用同一 gate：规则版本、内容权利、诊断、批改、瓶颈、复测、运营 owner。

## 4. Epic Dependency Map

```mermaid
flowchart LR
    A["Auth/Family"] --> B["Student Profile"]
    B --> C["Persistent Plan"]
    C --> D["Discovery/Compare/Path/Calendar"]
    B --> E["Learning Attempt Runtime"]
    F["Content Rights + Taxonomy"] --> E
    E --> G["Grading"]
    G --> H["Mastery"]
    C --> I["Gap/Bottleneck"]
    H --> I
    I --> J["Intervention + Adaptive Learning"]
    D --> K["Weekly Family Loop"]
    J --> K
```

Critical path：Content Rights/Taxonomy → Attempt Runtime → Grading Quality → Mastery → Bottleneck Closed Loop。

## 5. Sprint-level First 12 Weeks

| Sprint | Product outcome | Engineering/Content focus |
| --- | --- | --- |
| 0 (2 weeks) | Scope and launch blockers settled | Interviews, rights, privacy, architecture, event schema |
| 1 (2 weeks) | User can create family/student | Auth, family, profile migrations, shell |
| 2 (2 weeks) | Student and parent can share safely | Invite/revoke, RBAC, audit, role views |
| 3 (2 weeks) | Current PSLE plan persists | Goal/plan versions, migration, context-aware API |
| 4 (2 weeks) | Find and compare schools in student context | Search, compare, evidence and empty states |
| 5 (2 weeks) | Path and calendar connect to plan | Path graph, event model, Watchtower |

Math content work starts in Sprint 0 and runs continuously; waiting until Sprint 6 to begin content creates an 8–12 week delay.

## 6. Definition of Done

每个 epic 只有同时满足以下条件才完成：

- 对应页面或流程在开发前已有高保真原型、关键状态和交互说明，并在 [V1 原型索引](../../design/prototypes/v1/README.md) 记录为 `Approved for development`。
- Requirement 和 acceptance criteria 已映射。
- Desktop/mobile/loading/empty/partial/error/permission/entitlement/success 状态完成，并通过 [V1 状态矩阵](../../design/prototypes/v1/state-matrix.md) 验收。
- 权限矩阵和数据删除影响已评审。
- Analytics events 与 guardrail 已实现。
- Unit/integration/E2E 测试通过。
- AI 功能有 regression eval、置信度/降级和 feature flag。
- 中文/英文文案齐全，无硬编码用户文案。
- Runbook、owner 和 rollback 方式明确。
- 对外结论区分“代码完成、测试通过、线上验证”。

### 6.1 Definition of Ready — Prototype Gate

任何涉及页面、新流程或显著 UI 变化的 story，只有满足以下条件才可以进入 Sprint：

- 页面已登记到原型索引，且核心角色、任务和路由明确。
- 用户侧核心任务同时具备桌面核心态与 390 px 移动适配；高密度内部运营页可以声明桌面最小视口，P16 当前为 1024 px。
- Loading、empty、partial、error、permission、entitlement、success 状态已映射到 [V1 状态矩阵](../../design/prototypes/v1/state-matrix.md)；高风险恢复流程需要独立状态图。
- 主交互、数据字段、权限、埋点、SEO/noindex 边界已完成评审。
- Product、Design、Engineering 三方将该原型版本标记为 `Approved for development`。

未通过 Prototype Gate 的 story 状态只能是 Discovery 或 Design，不能转为 Ready for Development。

## 7. Environment and Delivery

| Environment | Data | AI | Users |
| --- | --- | --- | --- |
| Local | synthetic + local public snapshot | mock/low-cost | developers |
| CI | fixtures only | deterministic mocks + eval subset | automated |
| Staging | de-identified test profiles + current public data | production-like, isolated | staff/test families |
| Production | real family/student | approved models only | customers |

- 不复制真实儿童生产数据到开发环境。
- 数据库 migrations 前滚并具备可验证回滚/兼容策略。
- Planning、grading、tutor、notification 和 billing 各有独立 feature flag。
- AI 模型和 rubric 版本使用 canary；发现质量问题可回退而不重发前端。

## 8. Test Strategy

- Unit：规则、权限、score normalization、mastery、bottleneck ranking。
- Contract：Next.js proxy/Go API/schema/error codes。
- Integration：PostgreSQL、object storage、job queue、email。
- E2E：家长建档、学生邀请、规划、比较、学习、批改、申诉、删除。
- AI eval：golden set、边界分数、语言、提示注入、答案泄露、无证据数值。
- Content QA：rights、syllabus、rubric、item statistics、retirement。
- Accessibility：keyboard、screen reader、zoom 200%、reduced motion。
- Chaos/recovery：模型超时、队列重复、数据库 failover、上传失败、日期变更。

详细清单见 [qa-checklist.md](qa-checklist.md)。

## 9. Launch Dashboard

发布评审至少包含：

- Active families/students and onboarding completion。
- Plan activation、version regeneration、bottleneck action/resolution。
- Learning completion、answer loss、grading latency/failure。
- AI-human agreement、low-confidence、appeal/overturn、answer leakage。
- Permission denial、suspicious access、deletion SLA。
- Content rights expiry、data freshness、outdated rule usage。
- Cost per active student and AI cost per completed intervention。

## 10. Immediate Next Actions

1. 指定 Product、Academic、Privacy 三个决策 owner。
2. 先对当前 884 道 accepted imports 完成 Math P6 大纲/知识点/难度回填与双人抽检，形成 150–300 道可发布题/题组；2,263 道 review items 不计入供给。
3. 完成 8–12 个 P5/P6 家庭访谈，测试“首要瓶颈 + 七天计划”而不先测试更多导航。
4. 将现有学习中心解除 goal 前置，先完成结果页、错题库和真题复测原型，再进入开发。
5. 定义整卷 online/print form manifest 与首发手工结果回收 contract。
6. 将现有 `/pathways` 的 in-session plan 迁移设计成持久化 schema/API。
7. 在正式开发前评审 [开放问题](prd.md#17-open-questions) 并更新 [决策记录](decision-log.md)。
