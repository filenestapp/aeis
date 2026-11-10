# 用户故事与场景验收

## 1. Onboarding and Identity

| ID | User story | Priority | Acceptance criteria | Notes |
| --- | --- | --- | --- | --- |
| US-001 | 作为家长，我希望先回答少量问题就获得初版计划，以便先看到价值再完善档案 | Must | 只填写阶段、身份、位置/学校和估分即可生成；缺失字段明确标记 unknown | 不要求长表单 |
| US-002 | 作为多子女家长，我希望切换当前学生，避免把不同孩子的数据混在一起 | Must | 顶部持续显示当前学生；切换后页面、AI、收藏、计划和学习记录全部更新 | 切换有可访问标签 |
| US-003 | 作为家长，我希望邀请孩子登录并完成自己的学习任务 | Must | 邀请有到期；学生只看到授权档案；撤销后立即失效 | 家长保留 owner |
| US-004 | 作为学生，我希望知道平台为什么需要某项资料 | Must | 关键字段附近说明用途和影响；可跳过非必需项 | 年龄适配文案 |
| US-005 | 作为家长，我希望导出或删除家庭数据 | Must | 可申请结构化导出；删除有二次确认、状态和完成通知 | 删除影响需解释 |

## 2. Planning

| ID | User story | Priority | Acceptance criteria | Notes |
| --- | --- | --- | --- | --- |
| US-010 | 作为家长，我希望打开首页就看到当前结论、最大风险和下一步 | Must | 三项首屏可见且都能展开依据 | 参考设计的结论优先 |
| US-011 | 作为学生，我希望看到今天的一个可控任务，而不是一整张家长风险表 | Must | 学生首页主行动为一个任务；可查看与目标的连接 | 角色视图不同 |
| US-012 | 作为家庭，我希望用自然语言调整计划 | Must | “更保守/不要单性别/优先 IP”等变更服务端生成新版本；显示实际应用条件 | 未识别部分明确反馈 |
| US-013 | 作为家长，我希望比较新旧版本，知道为什么学校或路径改变 | Must | 显示新增、移除、分层、瓶颈、任务和限制变化 | 旧版可回看 |
| US-014 | 作为学生，我希望对家长设定的目标表达同意或保留意见 | Should | 学生可确认、提出替代或备注；家长看到但不覆盖学生表达 | 不做家庭冲突裁判 |

## 3. School Discovery and Comparison

| ID | User story | Priority | Acceptance criteria | Notes |
| --- | --- | --- | --- | --- |
| US-020 | 作为家长，我希望用一句话找符合估分、位置和偏好的学校 | Must | 系统展示解析条件；无结果时指出冲突并建议只放宽一个条件 | 不隐藏排序逻辑 |
| US-021 | 作为国际家庭，我希望搜索结果说明身份或申请路径差异 | Should | 适用时展示资格影响；未知则引导核对，不假设本地身份 | AEIS/P1 later |
| US-022 | 作为家长，我希望最多比较三所学校的重要差异 | Must | 相同口径对齐；缺失不是 0；学生相关差异置顶 | 移动端单列/切换 |
| US-023 | 作为学生，我希望了解学校课程、CCA 和环境是否支持我的兴趣 | Must | 学校页关联学生兴趣但不把比赛排名等同适配 | 事实/解释分开 |
| US-024 | 作为家长，我希望把学校加入目标、备选或探索清单 | Must | 三种状态互斥且可修改；写入计划版本/决策日志 | 不等于报名 |

## 4. Pathways and Calendar

| ID | User story | Priority | Acceptance criteria | Notes |
| --- | --- | --- | --- | --- |
| US-030 | 作为中学生，我希望看到不同路径的进入条件和出口，而不是只看到一条“最好路线” | Must | 每节点显示条件、时长、出口和替代；语言中性 | Full SBB/SEC versioned |
| US-031 | 作为家长，我希望路径根据孩子 cohort 使用正确规则 | Must | 规则带 effective year；旧 cohort 不被新规则静默覆盖 | Policy update tests |
| US-032 | 作为家庭，我希望官方日期和自己的任务在一张时间表中 | Must | official/plan/family/learning 视觉区分；时区正确 | 日期可筛选 |
| US-033 | 作为家长，我希望官方日期改变时知道影响 | Must | 产生变更通知；显示旧值/新值和受影响计划 | 不静默修改 |
| US-034 | 作为用户，我希望只接收我主动开启的提醒 | Must | 站内/邮件/推送可分别管理；营销与关键服务通知分开 | quiet hours later |

## 5. Bottleneck and Growth

| ID | User story | Priority | Acceptance criteria | Notes |
| --- | --- | --- | --- | --- |
| US-040 | 作为学生，我希望知道为什么这个问题是当前首要瓶颈 | Must | 显示目标条件、当前证据、影响、期限和可控性 | 不显示神秘总分 |
| US-041 | 作为学生，我希望把“不准确”的瓶颈退回 | Must | 可选择原因/补充说明；系统给次选或诊断任务；记录决策 | 用户控制 |
| US-042 | 作为家长，我希望系统区分“成绩弱项”和“资格/材料问题” | Must | 非学业问题不会生成刷题任务；显示负责人和截止日 | 类型化干预 |
| US-043 | 作为学生，我希望突破任务量适合本周可用时间 | Must | intervention 包含总时长；用户可降低负荷并触发重新排程 | 不以 guilt 激励 |
| US-044 | 作为家庭，我希望瓶颈只有在有新证据时才算解决 | Must | 勾任务不能解除；复测/连续证据/人工确认满足 policy 才解除 | 计划自动重算 |

## 6. Learning Center

| ID | User story | Priority | Acceptance criteria | Notes |
| --- | --- | --- | --- | --- |
| US-050 | 作为学生，我希望只看到符合当前年级的学习内容 | Must | 当前学生和年级持续可见；跨年级错误分配为 0；年级未知先确认 | grade hard gate |
| US-051 | 作为没有升学目标的学生，我希望仍可做诊断 | Must | 诊断按 grade × subject blueprint 启动，不要求 goal；目标连接为可选增强 | 独立学习价值 |
| US-052 | 作为学生，我希望按科目做整张试卷 | Must | 保留 paper/form、section、题序、分值和时间；结果可追溯到 immutable form | 不等于随机题组 |
| US-053 | 作为家庭，我希望选择在线测试或打印 | Must | 两种 delivery 共享 form manifest；打印包有 attempt code，回收结果需确认 | OCR later |
| US-054 | 作为学生，我希望练习中断后继续，不丢答案 | Must | 刷新、断网、换页可恢复；重复提交只产生一次 final attempt | autosave |
| US-055 | 作为学生，我希望结果告诉我具体错题、错因、知识点和解法 | Must | 结果页包含逐题反馈、标签、难度、错题入库和下一步，不只显示总分 | 低置信度标记 |
| US-056 | 作为学生，我希望有一个真正的错题库 | Must | 可按科目/知识点/错因/状态查看；记录原错、讲解、纠正、到期和复测证据 | 一级入口 |
| US-057 | 作为学生，我希望用未见过的真题证明已经掌握 | Must | 同年级、知识点、难度、题型；排除近期曝光；保存选择原因 | reassessment |
| US-058 | 作为学生，我希望 AI 给我举一返三练习 | Should | 明确 AI 标识；题目有 lineage、答案验证和审核；不冒充真题 | 不默认作高影响证据 |
| US-059 | 作为学生，我不同意 AI 分数时希望申请复核 | Must | 保留原评分和申诉原因；复核结果通知；受影响 mastery/plan 重算 | 有 SLA |
| US-059A | 作为家长，我希望看见进步和支持动作，而不是监控每一道错题 | Must | 家长摘要默认只显示趋势、瓶颈和支持事项；原始答案按权限展开 | 减少监督压力 |

## 7. Academic and Operations

| ID | User story | Priority | Acceptance criteria | Notes |
| --- | --- | --- | --- | --- |
| US-060 | 作为教研，我希望未审核题绝不发布 | Must | publish transaction 检查 rights、answer、rubric、reviewer、version | blocker |
| US-061 | 作为教研，我希望抽检低置信度 AI 批改 | Must | 队列可按科目/题型/模型/阈值筛选；修改写回并进入 regression set | 去标识化样本 |
| US-062 | 作为客服，我希望在授权和审计下处理批改申诉 | Must | 工单临时权限；敏感字段掩码；访问自动到期 | 无常驻浏览权限 |
| US-063 | 作为管理员，我希望遇到 AI 质量问题时关闭一个题型而非整个网站 | Must | grading/tutor/content feature flags 独立；关闭后回退人工/建议性反馈 | rollback tested |
| US-064 | 作为数据运营，我希望知道哪些计划使用过期规则或证据 | Must | freshness dashboard；超过 SLA 产生任务；可重算受影响计划 | cohort-aware |
| US-065 | 作为教研，我希望每道题都有可审核的大纲和难度标签 | Must | 显示候选 syllabus 片段、primary/secondary nodes、标签来源/置信度；发布前四眼审核 | 版本化 |
| US-066 | 作为内容运营，我希望题库只在内部管理 | Must | 家庭用户无 route/API 权限；ops 可导入、修复、审核、下线和查看质量报告 | noindex |
| US-067 | 作为教研，我希望真题与 AI 题清楚分开 | Must | source type、lineage、rights、derivative permission 和可用模式可查 | publish gate |

## 8. Edge Stories

| ID | User story | Priority | Acceptance criteria | Notes |
| --- | --- | --- | --- | --- |
| US-070 | 作为没有成绩的新学生，我希望先做诊断而不是被当作平均水平 | Must | 状态 unknown；计划标记有限信息；提供短诊断 | 不插值 |
| US-071 | 作为目标硬资格不满足的学生，我希望看到替代路径 | Must | 清楚说明阻断条件；至少一个最近替代或人工核对动作 | 不用失败页 |
| US-072 | 作为设备较慢的用户，我希望批改排队时仍能离开并稍后回来 | Must | job 状态持久；完成后站内通知；不会重复扣额度 | async |
| US-073 | 作为双语家庭，我希望中英文切换不改变计划含义 | Must | 数值/ID/状态相同；本地化只改变表达；正式学校名不误译 | zh-SG/en-SG |
| US-074 | 作为用户，我希望删除一条作答后知道对报告有什么影响 | Should | 删除前显示受影响 mastery/bottleneck；确认后重算并记录 | evidence lineage |
