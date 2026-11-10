# 数据模型

这个 PostgreSQL 数据库将“机构身份”“随时间变化的事实”和“来源证据”分开。迁移脚本位于 `db/migrations`，使用 JSONB、GIN/trigram 索引和约束保证可查询性与数据质量。

## 核心实体

- `institutions`：小学、中学、JC 和大学的稳定身份。`normalized_name + level` 是默认匹配键；MOE school code 可用时作为更强标识。
- `institution_aliases`：保留每个来源使用的名称和站内 key，解决缩写、括号后缀、改名等差异。
- `institution_profiles`：地址、联系方式、学校类型、SAP/IP 等当前资料。
- `school_subjects`：学校当前年度开设科目。
- `school_current_ccas`：学校当前年度 CCA，包括学段、类别、通用名称和学校自定义名称。
- `school_programmes`：MOE programme、Applied Learning Programme（ALP）、Learning for Life Programme（LLP）和经过来源标记的私立院校官方课程目录。
- `p1_registration`：一校、一年、一个 phase 一行；分别保存 vacancy、applicants、taken_up 和 ballot detail。
- `admission_cutoffs`：统一承载中学 PSLE AL、JC L1R5 和大学 IGP。`score_system` 明确量尺，避免把“越低越难”和其他分数混在一起比较。
- `cca_outcomes`：逐项保存比赛/展示的活动、奖项、组别、性别和赛区。
- `cca_rankings`：保存来源网站给出的聚合排名，并记录排名方法说明。它不是 MOE 官方统一排名。
- `institution_rankings`：保存 SGSchoolKaki 等来源的学校排名与分项 COP，区分排名年份、排名页面、类别和指标；`metric_text` 保留网站原始显示值，避免把 IP、G3、G2、G1 或 JC 各 stream 合并成一个分数。
- `education_statistics`：保存统计页的指标、年份、数值、单位和原始显示值。它既可容纳 SingStat 的人数/比例，也可容纳学费、教育支出和毕业生薪资等不同口径，`statistic_slug` 用于隔离页面语义。
- `syllabus_documents`：保存 MOE 教学大纲 PDF 的页面元数据、科目、版本年份、页数和完整文本；`source_document_id` 关联原始 PDF 快照。
- `syllabus_document_grades`: stores the inferred Primary 1-6 coverage and programme (`common`, `standard`, `foundation`, or `higher`) for each current syllabus, together with the evidence method, confidence and rationale. `syllabus_documents.is_current` identifies the newest imported version per subject while retaining historical documents.
- `syllabus_chunks`：按 PDF 页边界切分的检索单元，保存页码范围、标题、正文和 PostgreSQL `tsvector`/trigram 索引，英文使用全文检索，中文支持短语/子串检索，供知识检索和学习规划引用。
- `syllabus_chunk_grades`: maps each searchable syllabus chunk to Primary 1-6. Explicit grade wording is preferred; general curriculum guidance inherits the document scope at a lower confidence so grade-filtered retrieval does not silently lose shared material.
- `syllabus_question_matches`：教学大纲分段与题库题目的可解释匹配关系，支持 lexical、embedding、expert review 和 AI 等方法，并保留分数、理由和模型版本。

## 可追溯性

一次执行生成一条 `crawl_runs`；每个 URL 生成 `raw_documents`，原始 HTML/JSON 以 SHA-256 命名存到 `data/raw`。所有历史事实都带 `source_document_id`，因此可以回答“这个数从哪个页面、哪次抓取得到”。

## 时间语义

- P1 使用 registration year（整数）。
- 中学和 JC 使用发布页面标注的 admission year。
- 大学保留 `2025/2026` 这类 academic year，不强制压成单年。
- 学校当前资料是 snapshot；如要研究学校资料的历史变化，应将 `institution_profiles` 扩展成带 `valid_from/valid_to` 的 SCD Type 2 表。

## 身份匹配边界

自动匹配只做保守的名称标准化。同名但不同学段不会合并；无法确定的改名/合并关系应人工维护 alias，不做模糊字符串强行合并。

## Preschool and childcare pricing

The SGSchoolKaki preschool collector keeps preschool entities in the same
`institutions` identity table with `level = 'preschool'`. The related snapshot
tables are:

- `preschool_profiles`: centre code, scheme/operator, location, programmes,
  hours, flags and the current vacancy map.
- `preschool_fees`: directory minimum SC price plus optional detail-page rows
  by programme, session, citizenship and gross/subsidised amount.
- `preschool_charges`: registration, deposit, uniform, materials and insurance
  charges with frequency and required/optional status.
- `preschool_subsidy_rates`: effective-dated income-tier subsidy values.
- `preschool_programmes` and `preschool_vacancies`: normalized filters for
  planning and comparison views.

The API directory snapshot is complete for the upstream response. Detail-page
fees and subsidy rows are best effort and remain source-document linked; a
blocked page is not converted into a zero or estimated fee.
