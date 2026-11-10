# V1 核心交互规格

## 1. 全局交互

- 切换当前学生后，规划、收藏、学校适配、学习记录和提醒全部切换；切换前未提交内容需要确认。
- AI 输入自动携带当前学生和页面对象。修改目标、任务或档案时，先显示 diff，再由用户确认保存。
- 每个数据图表都提供年份/类别筛选和等价文本摘要。
- 所有私人路由必须认证且 `noindex`；公共学校、路径、日历与知识内容可索引。

### 1.1 Mobile shell

- P01–P15 的核心任务以 390 × 844 为最小设计基线；支持安全区、动态视口和虚拟键盘。
- 底部导航保持“规划、学校、路径、学习、更多”五个一级入口；当前学生和角色切换置于顶栏。
- 长列表、筛选、图表和对比采用纵向分段、吸顶上下文或逐校切换，不产生整页横向溢出。
- 主操作在单手可达区域；固定底栏不得遮挡表单错误、题目输入或最后一行内容。
- P16 教研运营台仅支持 1024 px 及以上桌面环境；移动访问显示明确的设备要求和安全退出，不渲染不可操作的压缩表格。

### 1.2 State and recovery contract

- 全部页面状态以 [state-matrix.md](state-matrix.md) 为实现和验收契约。
- 页面失败时保留最近可用数据和未提交输入；任何重试、提交、评分、通知或扣费必须幂等。
- `unknown`、`not available`、`not eligible`、`permission denied` 和 `subscription restricted` 是不同状态，不得共用 0、空字符串或同一文案。

## 2. 首次价值流程

`登录 → 创建学生档案 → 选择目标 → 获得第一版计划 → 查看首要瓶颈 → 开始诊断`

- Onboarding 只强制收集阶段、身份、邮编/学校、目标。
- 成绩未知时保持“未知”，提供 15–25 分钟诊断，不填入默认平均成绩。
- 第一版计划生成后，首屏必须同时出现结论、首要瓶颈和一个下一步。

## 3. 学校研究流程

`自然语言查询 → 条件 chips → 地图/列表 → 学校详情 → 三校对比 → 加入目标/备选`

- 无结果时解释冲突条件并建议只放宽一个条件。
- 对比时统一 score system、year 和 affiliation；缺失不视为 0。
- 将学校加入目标会触发计划新版本预览，不静默改写。

## 4. 瓶颈与学习闭环

`目标条件 → 差距 → 首要瓶颈 → 7 天计划 → 诊断/练习 → AI 反馈 → 复测 → 计划重算`

- 同时只激活一个首要瓶颈；可展示最多两个次要瓶颈。
- 勾选任务不等于解除瓶颈，必须有复测、连续表现或人工确认的新证据。
- 客观题确定性评分；开放题按 rubric 评分。低置信度反馈不写入 mastery。
- 批改反馈顺序：做对了什么、关键错因、如何修改、立即练习。

## 5. 订阅流程

- 未登录用户可免费使用学校搜索、详情、基础对比、公共路径与日历。
- 试用让一个学生获得初版规划和有限诊断。
- 家庭订阅开放多学生档案、计划版本、Watchtower、瓶颈干预、AI 批改、报告和提醒。
- 到期或取消不删除档案和答案；私人能力按规则只读或受限，公共能力继续可用。

## 6. 原型评审记录模板

| Field | Value |
| --- | --- |
| Page ID / route |  |
| Prototype version |  |
| Core role and task |  |
| Required states reviewed |  |
| Data contract reviewed |  |
| Accessibility reviewed |  |
| Product approval |  |
| Design approval |  |
| Engineering approval |  |
| Decision | Draft / Changes requested / Approved for development |
| Date |  |

## 7. V1 approval record

| Field | Value |
| --- | --- |
| Prototype version | V1 |
| Scope | P01–P16 desktop；P01–P15 mobile；S01–S06 critical states |
| Requester approval | Confirmed |
| Design package | Complete |
| Decision | Approved for development |
| Date | 2026-08-16 |
| Change policy | Material navigation、state、permission 或 recovery changes require a new design review |
