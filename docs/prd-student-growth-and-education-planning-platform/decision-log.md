# 产品决策记录

## Confirmed or Proposed Decisions

| Date | Decision | Status | Rationale | Owner | Revisit |
| --- | --- | --- | --- | --- | --- |
| 2026-08-15 | 产品从学校信息网站升级为“升学规划 + 学习提升”双闭环 | User-provided | 用户要求路径、瓶颈、成绩提升形成完整产品 | Requester | — |
| 2026-08-15 | 家庭/学生档案是一级实体，学校是被引用对象 | Proposed default | 支撑多学生、长期计划和个性化学习 | Product | After user review |
| 2026-08-15 | 家长 owner、学生受邀 member；角色首页不同 | Proposed default | 兼顾授权、付费和学生自主性 | Product/Privacy | Sprint 0 |
| 2026-08-15 | MVP 聚焦 P5–P6/PSLE | Confirmed by requester | 现有数据和 Agent 最成熟，最容易验证闭环 | Product | After Alpha evidence |
| 2026-08-15 | 题库采用自研核心诊断题 + 采购授权练习库 | Confirmed by requester | 诊断能力由平台掌握，授权内容加快练习覆盖；两类内容接受同一质量和权利校验 | Founder + Content | After supplier review |
| 2026-08-15 | 商业模式采用 B2C 家庭订阅，公共学校研究保持免费 | Confirmed by requester | 保持公开教育信息的获客与信任价值，把持续个性化规划和学习闭环作为订阅价值 | Founder + Product | Before pricing test |
| 2026-08-15 | Math 先于 English 进入 Alpha | Proposed default | 确定性评分比例高，快速验证学习闭环 | Academic | Sprint 0 |
| 2026-08-15 | 未校准前不显示录取概率 | Confirmed from current product | 历史 cutoff 不等于 outcome probability | Product/Data | Only after calibration gate |
| 2026-08-15 | LLM 不计算数值，只做意图和解释 | Proposed/consistent | 避免幻觉分数、日期和概率 | AI Lead | Architecture review |
| 2026-08-15 | 首要瓶颈同时只激活一个 | Proposed default | 提升聚焦和行动率，避免多任务过载 | Product/Academic | Alpha research |
| 2026-08-15 | 低置信度 AI 批改不进入 mastery | Proposed default | 防止错误反馈改变升学路径 | Academic/AI | Per item-type review |
| 2026-08-15 | 未成年人档案默认私密且不可搜索 | Required default | 儿童安全和 PDPC 指南方向 | Privacy | Legal review |
| 2026-08-15 | 用户上传试卷默认仅家庭私有，不进入公共题库/训练 | Proposed default | 版权、隐私和信任 | Privacy/Content | Sprint 0 |
| 2026-08-15 | 当前 Next.js/Go/PostgreSQL 技术栈继续使用 | User direction + current system | 降低迁移成本，现有规划 API 可复用 | Engineering | Architecture review |
| 2026-08-16 | 所有新页面、关键流程和 UI 大改必须先完成原型并通过三方评审，才能进入开发 | Confirmed by requester | 让开发以可评审的用户体验和状态契约为输入，减少返工与跨模块不一致 | Product + Design + Engineering | After first implementation cycle |
| 2026-08-16 | P01–P15 以 390 × 844 完成移动核心任务适配；P16 运营台保持桌面优先且最小视口为 1024 px | Confirmed by requester | 用户侧任务需要随时可用；教研复核依赖高密度并排证据，强行压缩会降低安全性与效率 | Product + Design + Engineering | Prototype sign-off |
| 2026-08-16 | 状态矩阵是研发与 QA 的契约，六个高风险恢复场景使用独立原型图 | Confirmed by requester | 覆盖数据缺失、网络失败和 AI 不确定性，同时避免研发临场推断异常行为 | Product + Design + Engineering | After first implementation cycle |
| 2026-08-16 | V1 的 16 个桌面核心态、15 个移动核心态和 6 个关键异常态批准进入开发 | Confirmed by requester | 页面、移动适配、关键恢复行为和开发门禁已经完成并获得明确确认 | Requester + Product | First implementation review |
| 2026-08-16 | 登录 session 使用有状态 JWT | Confirmed by requester | JWT 支持跨服务验证；PostgreSQL session 状态支持退出、设备撤销、封禁和即时失效 | Requester + Engineering | Security review before production |
| 2026-08-17 | 首页、找学校、学校比较的基础研究对未登录用户开放；登录用于保存、跨设备继续、学生专属评估和持续规划 | Confirmed by requester | 公开信息承担 SEO/GEO 获客和信任建立，个性化规划承担注册后的长期价值 | Requester + Product | Public discovery prototype review |
| 2026-08-17 | 视觉回归增强后置；保留现有基线，待公开页面结构和交互冻结后再扩展 | Confirmed by requester | 先验证公开任务完成和注册转化，避免在结构未稳定时反复更新截图基线 | Product + QA | Public discovery release |
| 2026-08-19 | Question Bank 仅作为后台内容基础设施，不向学生/家长或公开站露出 | Confirmed by requester | 用户应围绕学习任务行动，而不是无目的浏览题库；同时降低答案与版权暴露 | Product + Content | Learning Center V2 review |
| 2026-08-19 | 学习中心按当前学生年级硬过滤，诊断不依赖教育规划目标 | Confirmed by requester | 年级是内容适配前提；没有升学目标的学生也应能了解当前水平 | Product + Academic | After Alpha evidence |
| 2026-08-19 | 每个科目支持整卷与诊断，并同时设计在线与打印交付 | Confirmed by requester | 覆盖正式模拟、快速定位和家庭纸面学习场景 | Product + Engineering | Print pilot |
| 2026-08-19 | 错题库是学习中心的一级核心能力 | Confirmed by requester | 学习价值来自错误被解释、复练和验证解决，而非题量 | Product + Academic | Alpha usability |
| 2026-08-19 | 复测优先使用未见真题；AI 可举一返三但必须标识、追溯和审核 | Confirmed by requester | 区分高可信测量与低成本练习扩展 | Academic + AI | Per item-type gate |
| 2026-08-19 | 每道可分配题必须依据教学大纲标注知识点、难度及治理信息 | Confirmed by requester | 支撑可靠选题、诊断、错题复测和可解释反馈 | Academic + Content | Tagging QA gate |

## Decisions Required Before Sprint 1

| ID | Decision | Options | Recommended default | Decision owner |
| --- | --- | --- | --- | --- |
| D-003 | 数据存储/模型地区与供应商 | Multiple vendor choices | Provider contract forbids training and limits retention | Engineering + Privacy |
| D-004 | 学生最低独立使用年龄 | Direct sign-up / parent invitation | Parent creates profile, student invited | Privacy |
| D-005 | 教师角色 | MVP / later / never | Data model only, UI later | Product |
| D-006 | 作文自动计分 | Score now / feedback only / human review | Feedback only until domain gate | Academic |

## Decision Rules

- 用户明确决定优先于文档默认。
- 涉及儿童隐私、内容版权、自动评分的决定需要对应 owner 同意，不能只由产品决定。
- 规则改变后记录适用 cohort/year；不能回写覆盖历史计划。
- 每个重大决定应记录预计验证方式和复议日期，而不是永久固定。
