# 狮城成长规划 V1 原型索引

状态：Approved for development  
画布：Desktop 1440 × 1024；Mobile 390 × 844 核心任务适配  
覆盖范围：P5–P6 / PSLE 首发闭环  
视觉基线：[design-system.md](design-system.md)  
交互说明：[interaction-spec.md](interaction-spec.md)  
状态契约：[state-matrix.md](state-matrix.md)

## 1. 页面原型清单

| ID | 页面 | 建议路由 | 主要角色 | 核心任务 | Desktop | Mobile | 状态 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P00 | 公共发现首页 | `/` | 家长、学生、游客 | 先获得公开答案，再自然进入找学校、比较和家庭规划 | `desktop/00-public-discovery-home.png` | `mobile/00-public-discovery-home-mobile.png` | Approved for development |
| P01 | 登录与欢迎 | `/login` | 家长 | 理解价值并安全登录 | `desktop/01-auth-welcome.png` | `mobile/01-auth-welcome-mobile.png` | Approved for development |
| P02 | 建立学生档案 | `/onboarding/students/new` | 家长 | 在低负担流程中创建可用档案 | `desktop/02-student-onboarding.png` | `mobile/02-student-onboarding-mobile.png` | Approved for development |
| P03 | 家长首页 / 我的规划 | `/plan` | 家长 | 看结论、瓶颈、下一步和家庭提醒 | `desktop/03-parent-plan-dashboard.png` | `mobile/03-parent-plan-dashboard-mobile.png` | Approved for development |
| P04 | 学生首页 / 今天 | `/student/today` | 学生 | 知道今天为什么学、完成什么 | `desktop/04-student-today-dashboard.png` | `mobile/04-student-today-dashboard-mobile.png` | Approved for development |
| P05 | 瓶颈与 7 天突破计划 | `/plan/bottlenecks/[id]` | 家长、学生 | 理解首要瓶颈并执行干预 | `desktop/05-bottleneck-intervention.png` | `mobile/05-bottleneck-intervention-mobile.png` | Approved for development |
| P06 | 找学校 | `/schools` | 家长、学生、游客 | 按学生条件搜索、筛选和收藏 | `desktop/06-school-finder.png` | `mobile/06-school-finder-mobile.png` | Approved for development |
| P07 | 学校详情 | `/schools/[slug]` | 家长、学生、游客 | 查看完整信息、历年趋势和适配解释 | `desktop/07-school-detail.png` | `mobile/07-school-detail-mobile.png` | Approved for development |
| P08 | 学校对比 | `/compare` | 家长、学生、游客 | 对齐口径比较最多三校 | `desktop/08-school-comparison.png` | `mobile/08-school-comparison-mobile.png` | Approved for development |
| P09 | 升学路径 | `/pathways` | 家长、学生、游客 | 理解当前节点、条件和替代路径 | `desktop/09-education-pathways.png` | `mobile/09-education-pathways-mobile.png` | Approved for development |
| P10 | 时间表 | `/calendar` | 家长、学生、游客 | 查看官方日期、阶段节点和近期行动 | `desktop/10-calendar-timeline.png` | `mobile/10-calendar-timeline-mobile.png` | Approved for development |
| P11 | 学习中心 | `/learn` | 学生 | 进入诊断、今日练习、错题和测评 | `desktop/11-learning-center.png` | `mobile/11-learning-center-mobile.png` | Approved for development |
| P12 | 学习会话 | `/learn/session/[id]` | 学生 | 完成可恢复的题目并按阶梯获取提示 | `desktop/12-learning-session.png` | `mobile/12-learning-session-mobile.png` | Approved for development |
| P13 | AI 批改与反馈 | `/learn/session/[id]/feedback` | 学生、家长 | 看评分证据、错因、修改和下一题 | `desktop/13-ai-grading-feedback.png` | `mobile/13-ai-grading-feedback-mobile.png` | Approved for development |
| P14 | 用户中心 | `/account/family` | 家长 | 管理家庭、学生、权限、隐私和数据 | `desktop/14-user-center.png` | `mobile/14-user-center-mobile.png` | Approved for development |
| P15 | 家庭订阅 | `/account/subscription` | 家长 | 理解免费边界并管理家庭订阅 | `desktop/15-family-subscription.png` | `mobile/15-family-subscription-mobile.png` | Approved for development |
| P16 | 内容与批改运营台 | `/ops/content` | 教研、运营 | 审核题目、rubric 与低置信度批改 | `desktop/16-academic-operations.png` | Desktop only，最小 1024 px | Approved for development |

总览图：[Desktop](prototype-contact-sheet.png) · [Mobile](mobile-contact-sheet.png) · [关键状态](state-contact-sheet.png)

P00 设计规格：[public-discovery-spec.md](public-discovery-spec.md)。P00 是公共入口重设计，P06 / P07 / P08 / P09 / P10 的后续页面实现需沿用其“公开可查、登录增值、阶段路径”的信息架构。

本轮 P06 / P07 / P08 / P09 / P10 / P11 公共适配已完成：`/schools` 使用公开目录与匿名比较条，`/schools/[slug]` 使用公开学校轮廓、完整资料、历年筛选和渐进式规划入口，`/compare` 使用公共同口径比较与移动端逐校查看，`/pathways` 使用公开阶段路径与条件说明，`/calendar` 使用公开学年时间线、阶段 / 类别筛选和月历 / 列表视图，`/learn` 使用公开学习方法与登录后私有学习空间；原 P06 / P07 / P08 / P09 / P10 / P11 原型继续作为布局、密度和信息层级的视觉基线。

## 2. 本轮设计 QA

- 16 / 16 个桌面核心态、15 / 15 个用户侧移动核心态和 6 / 6 个关键异常态均已生成并持久化到项目目录。
- 全部页面使用同一品牌壳层、学生上下文、颜色语义和数据表达原则。
- P16 为高密度教研运营台，明确仅支持 1024 px 及以上桌面环境，不以压缩后的移动端表格替代真实任务。
- 学校搜索与对比中的性别字段已复核并修正；未确认通勤时间统一显示“待确认”。
- AI 批改页的题目、得分、rubric、错因和下一步已完成一致性复核。
- 升学路径页的未来 90 天日期已按 2026-08-16 的上下文修正。
- 运营台使用中性授权包名称和“原型示例数据”，不暗示真实供应商合作或线上指标。
- P00 已采用方向 2 的阶段路径探索结构，并使用方向 3 提供的新加坡地标背景修订；桌面与 390 px 移动关键态均已归档。
- 用户已于 2026-08-16 确认整套原型；当前状态为 `Approved for development`，后续 UI 实现必须以本版本和状态矩阵为基线。

## 3. 页面状态要求

每个页面进入开发前必须符合 [状态矩阵](state-matrix.md)。V1 已为高风险异常建立 6 张独立状态图：

- 规划尚无目标。
- 学校条件冲突导致无结果。
- 学校详情只有部分年度数据。
- 规划服务失败但保留上一版本与待处理修改。
- 学习会话离线保存与恢复。
- AI 批改低置信度、暂不评分并进入复核。

Loading、permission、entitlement、confirmation 等其余状态以状态矩阵作为实现与验收契约，不允许由研发临场猜测。

## 4. 设计到开发门禁

任何新页面、关键流程或现有页面的大改，在进入实现前都必须满足：

1. 在此索引登记页面、角色、任务、路由和负责人。
2. 用户侧核心任务具备桌面与 390 px 移动高保真原型；P16 运营台按桌面约束验收。
3. 写明主交互、关键状态、权限、数据和埋点要求，并映射到状态矩阵。
4. Product、Design 和 Engineering 共同完成原型评审。
5. 评审结论为 `Approved for development`，并记录版本与日期。

未通过以上门禁的需求只能进入需求澄清或设计阶段，不得进入开发 Sprint。
