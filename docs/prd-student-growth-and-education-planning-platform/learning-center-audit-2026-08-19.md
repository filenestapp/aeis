# 学习中心现状审查

日期：2026-08-19  
范围：本地 `/zh-SG/learn` 的真实登录流程、诊断、结果和诊断后首页  
环境：Web `http://localhost:3101`；API `http://localhost:18080`；本地测试学生 P6  
结论：**现有实现具备学习会话、科目、掌握度和复习排程的技术基础，但还不是可用的题库学习产品。最大缺口是诊断被规划目标阻断、题库与学习运行时脱节、结果页缺少逐题反馈，以及“错题复习”没有真正的错题库。**

## 1. Current Journey Evidence

### Step 1 — Learning Center empty state

![学习中心初始状态](../../artifacts/learning-center-audit-20260819/02-learning-center-empty.png)

健康度：**Partial**。首页已有诊断、每日练习、错题复习、阶段测评、科目 tabs、掌握度和复习节奏等信息架构；但默认推荐只有 Mathematics，入口没有年级、整卷或打印选择。

### Step 2 — Diagnostic blocked by planning

![诊断被教育目标阻断](../../artifacts/learning-center-audit-20260819/03-diagnostic-blocked-by-plan.png)

健康度：**Fail**。点击诊断后出现“请先在‘我的规划’建立升学目标”。这与“根据当前学生年级即可做诊断”的核心任务冲突，也阻断没有规划需求、只想了解水平的学生。

### Step 3 — Active diagnostic

![诊断作答界面](../../artifacts/learning-center-audit-20260819/04-active-diagnostic.png)

健康度：**Partial**。会话可以作答并保存，但只使用 3 道 seed Math 题；没有展示年级、教学大纲版本、知识点、难度、题目来源、整卷 identity 或打印入口。界面出现英文目的文案，与 zh-SG 页面混排。

### Step 4 — Diagnostic result

![诊断结果界面](../../artifacts/learning-center-audit-20260819/05-diagnostic-result.png)

健康度：**Fail**。结果只显示 `2 / 3` 和“回到我的规划”，不显示错题、正确答案、解法、错因、知识点、难度、复测或 AI 举一返三。桌面布局稳定地压缩到左侧窄栏并出现标题重叠，是可见的 reflow/layout 缺陷。

### Step 5 — Post-diagnostic dashboard

![诊断后的学习中心](../../artifacts/learning-center-audit-20260819/06-post-diagnostic-dashboard.png)

健康度：**Partial**。系统能更新 mastery 和复习排程，说明学习证据链已有基础；但推荐文案暴露 raw key `growth.practice.math`，出现中英混排，最近反馈仍为空。“错题复习”只跳到待处理摘要，显示 0 道错题到期，没有保存本次真实错误。

## 2. What Is Working

- 当前学生上下文、P6 科目 tabs、session、attempt、确定性评分、mastery snapshot 和 review schedule 已有端到端基础。
- 首页已尝试把推荐、学习入口、掌握度、近期反馈和周节奏放到一个页面。
- 作答控件具有基础语义：heading、tablist、radio、spinbutton、label 和 alert 可在 DOM 中识别。
- 结果能够写回学习状态，而不是停留在前端临时分数。

## 3. Product Gaps

| Target capability | Current evidence | Gap | Priority |
| --- | --- | --- | --- |
| 题库只作为后台基础设施 | 存在面向登录用户的 `/question-bank` 页面与 API | 学生仍可浏览题库；与新产品边界冲突 | P0 |
| 按当前学生年级筛选 | 页面显示 P6 Alpha 科目，但运行时主要依赖 seed curriculum | 导入题库未成为 grade-bound 内容来源 | P0 |
| 整张试卷 | 只有 1–3 题 session | 无 paper/form、section、题序、总分与整卷结果 | P0 |
| 独立诊断 | 需要先建立教育目标 | 不应把规划作为学习前置条件 | P0 |
| 在线测试 | 基础作答可用 | 缺完整导航、计时、逐题结果和整卷恢复体验 | P0 |
| 打印 | 当前无入口 | 缺 print manifest、答题纸和结果回收 | P1 |
| 错题库 | 只有 review schedule 摘要 | 没有错误记录、错因、讲解、生命周期和复测 | P0 |
| AI 举一返三 | 当前无入口 | 缺生成 lineage、审核、标签和真题/AI 区分 | P1 |
| 真题随机复测 | 当前无导入题适配 | 缺同知识点/难度筛选和曝光控制 | P0 |
| 大纲标签 | 有 syllabus 文档/分块表 | 当前 3,147 题的 `syllabus_question_matches` 为 0 | P0 |

## 4. Data and Content Reality

审查时的本地数据库状态：

| Resource | Count | Interpretation |
| --- | ---: | --- |
| `question_bank_items` | 3,147 | 已导入真题/试卷题目 |
| `quality_status = accepted` | 884 | 可进入下一阶段标签与抽检，不等于已可分配 |
| `quality_status = review` | 2,263 | 仍需内容校验 |
| `syllabus_documents` | 24 | 已有大纲文档基础 |
| `syllabus_chunks` | 781 | 已有可检索的大纲分块 |
| `syllabus_question_matches` | 0 | 现有题目尚未完成大纲映射 |
| `curricula` / `knowledge_nodes` | 3 / 9 | 学习运行时只有 Alpha taxonomy |
| `questions` / `question_versions` | 25 / 21 | 在线学习仍依赖少量 seed content |

因此，“题库已入库”与“学习中心能按知识点可靠选题”是两件不同的事。下一阶段必须建立内容适配层和标签发布门禁，不能把 3,147 直接视为可用学习题。

## 5. UX and Accessibility Risks

- 结果页在桌面视口出现稳定的窄栏压缩和标题重叠，需作为 P0 layout regression。
- 重复“保存答案”按钮需要包含题号的可访问名称。
- 科目 tabs 需要正确的 tab/panel 关联、选中状态和键盘切换验证。
- raw key 与中英混排破坏理解，也会给 screen reader 用户造成不一致。
- “错题复习”当前 anchor 指向摘要而非可操作错题列表，链接名称与结果不匹配。
- Disabled controls 需要说明原因和恢复动作。
- 颜色不能成为正确/错误、掌握度或到期状态的唯一表达。

本次仅验证了可见界面和 DOM 语义，没有完成键盘全流程、焦点管理、screen reader、对比度、200% zoom 或移动端审查；不能据此声称达到 WCAG 2.2 AA。

## 6. Recommended Information Architecture

```text
学习中心
├── 当前学生 + 年级
├── 错题待复测
├── 科目
│   ├── 整张试卷
│   │   ├── 在线测试
│   │   └── 打印
│   ├── 快速诊断
│   ├── 针对练习
│   └── 错题库
├── 最近反馈
└── 掌握度与复习计划

内部内容运营
└── 题库导入、标签、审核、权利、版本、下线与统计
```

完整目标规格见 [学习中心 V2 产品规格](learning-center.md)。

## 7. Recommended Delivery Order

1. 隐藏/移除用户侧题库入口；解除诊断与教育目标的硬依赖。
2. 建立 syllabus 标签模型，优先处理 884 道 accepted 题并完成抽样验收。
3. 把导入题库适配到 immutable question version / assessment form。
4. 重做结果页和一级错题库，再上线真题复测。
5. 增加整卷 online/print；最后开放审核过的 AI 变式。

## 8. Evidence Limits

- 使用本地测试账户和 P6 学生完成一次 3 题 Mathematics 诊断，结果 2/3。
- 本次操作写入本地测试学习数据，并为测试学生建立了教育目标。
- 没有修改生产数据，也没有验证外部浏览器、真实打印机、OCR 或高并发。
- 文档中的数据库数量是 2026-08-19 本地快照，后续应由数据质量仪表盘自动生成。
