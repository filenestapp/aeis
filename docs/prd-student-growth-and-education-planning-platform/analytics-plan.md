# 数据分析与实验计划

## 1. Measurement Principles

- 证明家庭做出了更清晰的决定，学生解决了真实瓶颈，而不只统计页面浏览和题量。
- 不用学习时长、连续打卡或题量单独代表成绩提升。
- 儿童数据分析采用最小化、聚合阈值和角色隔离；不建立广告画像。
- 所有 AI 质量指标按科目、年级、语言、题型、模型和 rubric 切片。

## 2. North Star and Guardrails

### North Star

**Monthly Verified Progressing Students (MVPS)**：30 天内至少有一个活动目标，并完成一个与首要瓶颈关联的 intervention，且产生通过质量门槛的新证据（复测、人工确认或有效学习趋势）的学生数。

North Star 不要求瓶颈已经解除，避免只奖励短而容易的目标。

### Guardrails

- Child privacy/security incidents = 0。
- Harmful certainty outputs = 0。
- Answer-loss rate <0.1%。
- Low-confidence grading incorrectly counted toward mastery = 0。
- Appeal overturn rate 和不同群体差异保持在题型批准门槛内。
- Median weekly planned load 不超过用户设定预算。
- Cross-grade content assignment = 0。
- Unreviewed or untagged question assignment = 0。
- AI-generated item shown as a real past-paper question = 0。

## 3. Metric Definitions

| Metric | Definition | Baseline | Target | Instrumentation |
| --- | --- | --- | --- | --- |
| Profile activation | 创建学生后 24h 内生成首个 plan | TBD | ≥65% Beta | student_created → plan_generated |
| Time to first plan | 注册到首个有效 plan 的中位时间 | TBD | <10 min | auth/profile/plan timestamps |
| Plan confirmation | plan 生成后 7d 内确认一个 active goal | TBD | ≥50% | goal_confirmed |
| 7-day action rate | bottleneck 呈现后 72h 内开始 intervention | TBD | ≥55% | bottleneck_viewed → session/task start |
| Intervention completion | 已开始 intervention 中完成所有必需任务 | TBD | ≥65% | intervention events |
| Verified progress | intervention 结束后产生合格新证据 | TBD | ≥50% | evidence_created + quality flag |
| Bottleneck resolution | 28d 内达到解除 policy 的 bottleneck | TBD | Alpha 建基线；Beta ≥25% | bottleneck_resolved |
| Plan refresh | 新证据后 24h 内 plan 成功重算并被查看 | TBD | ≥80% | evidence → plan_version → viewed |
| Learning completion | 开始 session 后提交的比例 | TBD | ≥70% | learning events |
| Diagnostic access | 尝试开始诊断中未被规划状态阻断的比例 | Current flow fails without goal | 100% | diagnostic_requested → session_started |
| Whole-paper completion | 开始整卷后提交的比例 | TBD | Alpha 建基线 | assessment_form_started → completed |
| Print reconciliation | 生成打印包后 14d 内确认结果的比例 | TBD | Pilot 建基线 | print_generated → print_result_confirmed |
| Wrong-answer completeness | 错误 attempt 产生完整错题记录的比例 | Current implementation absent | 100% | incorrect_attempt → wrong_answer_created |
| Wrong-answer resolution | 28d 内通过合格复测进入 resolved 的错题比例 | TBD | Alpha 建基线 | wrong_answer_created → resolved |
| Wrong-answer recurrence | resolved 后在同知识点再次失败的比例 | TBD | 观察并下降 | resolved → reopened/new evidence |
| Syllabus tag coverage | 可分配题中通过审核的 required tags 覆盖率 | 0 matches for imported corpus | 100% | content review facts |
| Tag agreement | 双人审核 primary grade/subject/node 一致率 | TBD | grade/subject ≥98%；node 由教研设门槛 | content QA |
| Real vs AI retest stability | 真题与 AI 变式通过后的后续 mastery 稳定性 | TBD | 分开监控，不合并 | source_type + evidence |
| Hint dependence | 按 level 使用提示后的完成分布 | TBD | 观察，不设单一目标 | hint_requested |
| Grading agreement | AI/确定性结果与人类 gold 的 criterion agreement | TBD | 题型门槛 | offline/online review |
| Appeal rate | final grades 中被申诉比例 | TBD | 监控 | grading_appealed |
| Appeal overturn | 申诉后 score/criterion 改变比例 | TBD | 题型门槛；异常自动停用 | grading_reviewed |
| Reminder usefulness | 提醒后 7d 内完成关联 action 且未退订 | TBD | ≥20% | notification events |

## 4. Event Taxonomy

### 4.1 Identity/Profile

| Event | Trigger | Required properties |
| --- | --- | --- |
| family_created | Family committed | family_id_hash, locale |
| student_created | Student profile committed | student_id_hash, stage, creator_role |
| profile_field_updated | Confirmed field change | field_type, source_type, completeness_delta |
| member_invited | Invite sent | role, student_scope_count |
| member_access_revoked | Revocation committed | role, reason_code |
| consent_changed | Consent granted/withdrawn | purpose, version, state |

### 4.2 Planning/Schools

| Event | Trigger | Required properties |
| --- | --- | --- |
| goal_created | Goal saved | goal_type, priority, target_date_bucket |
| plan_generated | Server plan persisted | scenario, version, trigger, latency, limitations |
| plan_viewed | Decision card visible | version, viewer_role |
| plan_change_reviewed | Diff opened | change_counts, source_version |
| recommendation_actioned | Added/removed/accepted | object_type, action, band |
| school_search_submitted | Parsed search runs | stage, condition_count, result_count |
| school_compare_viewed | Compare visible | school_count, comparable_dimension_count |
| pathway_node_viewed | Node opened | node_type, cohort, status |
| calendar_reminder_changed | Reminder preference changes | event_type, channel, lead_time |

### 4.3 Bottleneck/Learning

| Event | Trigger | Required properties |
| --- | --- | --- |
| bottleneck_identified | Active bottleneck persisted | category, confidence, controllability, trigger |
| bottleneck_viewed | Explanation visible | viewer_role, category |
| bottleneck_rejected | User rejects | reason_code, replacement_action |
| intervention_started | First required task starts | category, planned_minutes, task_count |
| learning_session_started | Session starts | session_type, subject, bottleneck_link, planned_minutes |
| assessment_form_created | Whole paper/diagnostic form frozen | mode, delivery, grade, subject, syllabus_version, item_count |
| print_artifact_generated | Print package ready | form_type, page_count, generation_latency; no document URL |
| print_result_confirmed | Paper results confirmed | input_method, item_count, correction_count |
| answer_saved | Draft server-acknowledged | item_type, sequence; no answer content |
| hint_requested | Hint delivered | hint_level, item_type |
| attempt_submitted | Final submit | item_type, duration_bucket, hint_level |
| grading_completed | Final/queued feedback ready | grader_type, confidence_bucket, latency, mastery_eligible |
| grading_appealed | Appeal submitted | subject, item_type, reason_code |
| mastery_state_changed | State band changes | subject, knowledge_node, from, to, evidence_count_bucket |
| wrong_answer_created | Eligible incorrect attempt recorded | subject, knowledge_node, error_type, source_type |
| wrong_answer_state_changed | Wrong-answer lifecycle transition | from, to, evidence_type, days_since_first_error |
| retest_items_selected | Retest form frozen | source_policy, real_count, ai_count, unseen_count, difficulty_delta |
| ai_variant_reviewed | Generated item accepted/rejected | subject, grade, item_type, decision, reason_code |
| bottleneck_resolved | Release policy satisfied | category, days_active, evidence_type |

### 4.4 Privacy Rules for Events

- 不记录原始答案、自由文本、姓名、email、完整邮编或学校备注。
- 使用服务端生成的 scoped hash，禁止跨环境复用。
- 精细成绩/年龄使用 bucket；小样本报表设最小阈值。
- 同意撤回/删除后，个人事件按策略删除或不可逆去标识化。

## 5. Funnels

### 5.1 Planning Activation

```text
Sign up → Student created → First plan → Goal confirmed → Bottleneck viewed → Action started
```

按 parent/student、local/international、stage、profile completeness 分析，不按学校或儿童可识别组合公开。

### 5.2 Learning Progress

```text
Grade confirmed → Subject selected → Diagnostic/whole paper → Completed → Wrong answers created
→ Explanation/practice → Unseen real-question or approved AI retest → Resolved → Verified progress
```

不要只看“题目提交数”。

## 6. Experiments

| Experiment | Hypothesis | Primary metric | Guardrails |
| --- | --- | --- | --- |
| Conclusion-first onboarding | 先出有限信息计划提高 activation | first plan + goal confirm | harmful certainty, later profile correction |
| One bottleneck vs three | 单一瓶颈提高 action rate | 7-day action | rejection, perceived accuracy |
| 15 vs 25 minute daily plan | 较短计划提高完成且不降低 verified progress | completion + progress | overload feedback, retention |
| Student “why this task” copy | 显示目标连接提高 session start | start rate | anxiety feedback |
| Parent summary granularity | 只给趋势/支持减少监督冲突 | weekly review + student continuation | parent usefulness |

涉及儿童的实验先做风险评审；不对安全、隐私、答案泄露或是否显示录取保证做实验。

## 7. Reporting Cadence

- Daily operations：errors、answer loss、grading queue、low confidence、permission denials、content expiry。
- Weekly product：activation、action、completion、appeals、plan refresh、qualitative feedback。
- Biweekly academic：item quality、grading agreement、misconceptions、mastery transitions。
- Monthly leadership：MVPS、retention、cost, privacy/security, content supply, roadmap gates。
- Release review：按用户群与题型的 guardrail，不允许总体平均掩盖某语言/题型问题。
