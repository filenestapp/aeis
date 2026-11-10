# RAG 向量化与 AI 升学专家架构

## 结论

不要把所有采集数据直接转成向量。数字、日期、阶段、身份、性别、学校和历史记录必须继续由 PostgreSQL 的结构化工具计算；向量检索用于理解长文本、政策解释、课程内容、新闻和跨语言表达。专家回答使用两条通道：

```text
用户问题
  ↓
意图/范围路由（阶段、科目、学校、年份、语言）
  ├─ 结构化工具：P1、截分点、CCA、IGP、学费、日期、学校属性
  └─ 混合 RAG：MOE 政策、admissions、校历、新闻、知识文章、教学大纲
        ↓
  过滤 → lexical + vector → RRF → 可选 rerank → 证据去重
        ↓
  专家回答（每个事实引用证据；证据不足时不生成结论）
```

## 资料分层

| 数据类别 | 例子 | 默认策略 | 原因 |
| --- | --- | --- | --- |
| 结构化事实 | P1 phase、vacancy、applicants、PSLE/JC/Poly/University cutoff、CCA rank | SQL/tool first；必要时生成摘要向量 | 精确数字、筛选和排序不能靠相似度 |
| 长文政策 | admissions、AEIS、Academic Calendar 说明、MOE 政策文章 | section-aware embedding + lexical | 需要按问题检索解释段落 |
| 教学内容 | MOE syllabus PDF/chunk、知识库 | subject/grade/programme 过滤后 hybrid RAG | 需要与学习阶段和题目匹配 |
| 学校事实 | 学校概览、课程、CCA、地点 | school profile card + structured tool | 学校名和属性是高频实体，不应依赖模糊向量 |
| 新闻与 insights | MOE news、SchoolMatters insights | 时间/主题过滤 + embedding | 新鲜度、主题和发布日期决定答案质量 |
| 题库 | SGExam、approved question versions | 内部语义索引；发布门禁仍由题库控制 | 仅用于教研、匹配和复测，不能变成公开题库 |

## 向量文档规范

每个 RAG chunk 必须保存：

- `source_type`：`knowledge_document`、`syllabus_chunk`、`school_profile`、`structured_fact`。
- `source_id`、`source_document_id`、`source_url`、`source_retrieved_at`。
- `source_locale`、`domain`、`stage`、`subject`、`school_slug`、`academic_year`、`effective_from`、`effective_to`。
- `title`、`heading`、`content_text`、`contextual_text`、`content_hash`、`chunk_index`。
- `embedding_model`、`dimensions`、`index_version`。

### Chunking

- 政策/新闻：按 heading 和段落切分，约 500–900 tokens，重叠 80–120 tokens。
- 教学大纲：保留 subject、grade、programme、document year，按页和小节切分，不跨章节拼接。
- 学校卡片：一校一张事实卡；历史数据不塞进无限长文本，按 year/domain 生成小卡片。
- 结构化统计：生成可读的事实摘要用于语义召回，同时保留原行给 SQL 工具作最终数值依据。

## 检索质量与速度

1. 先做 query normalization：学校别名、P1/PSLE/AEIS/DSA/JC/Poly 等缩写归一化。
2. 先做 metadata filter，再召回，避免全库搜索：locale、stage、subject、school、year、domain。
3. lexical 召回 30 条 + vector 召回 30 条，使用 RRF 合并；同一 source 最多保留 2 条。
4. 对 Top 20 做轻量 rerank；只有进入最终 Top 8 的证据才发给模型。
5. 对公开、无学生上下文的问题缓存 `normalized_query + locale + filter + index_version`，TTL 10 分钟。
6. embedding 按 `content_hash + model + dimensions` 增量更新；模型切换不覆盖旧向量，先双写再切换。
7. 所有高影响数值答案先调用结构化 tool，再让模型解释；不能从向量片段推算录取概率。

## AI 专家入口

入口 `/assistant` 保留为公开专家入口，登录后增加学生上下文，但不把儿童隐私放进公共检索缓存。入口需要提供三个显式模式：

- **查政策**：MOE、AEIS、校历、报名规则。
- **选学校**：学校事实、P1/PSLE/DSA/CCA、比较和下一步。
- **学业规划**：教学大纲、错题、阶段测评、学习瓶颈；只读取当前学生授权数据。

模型输出固定为：

```json
{
  "conclusion": "...",
  "actions": ["..."],
  "risks": ["..."],
  "evidenceIds": ["S1", "S2"],
  "structuredToolCalls": ["school_cutoff_trend"]
}
```

没有证据的事实降级为“证据不足”，不能返回看似确定的数字。回答审计记录只保存 query hash、intent、filter、模型、证据 ID 和延迟，不保存儿童自由文本答案。

## 当前环境状态

- `api/internal/rag` 已有增量 embedding、lexical + vector RRF、引用校验和 trace。
- 全量候选清单为 63,748 个 chunk：knowledge documents 3,595、syllabus chunks 4,010、school profiles 711、structured facts 55,432。
- RAG 使用现有本机 PostgreSQL 14.23 与 pgvector 0.7.1；未升级数据库、扩展或其他数据库。索引库为 `aeis_ai_vectors`，迁移 `001_public_rag.sql` 与 `002_structured_facts.sql` 已执行。
- 新模型 `qwen/qwen3-embedding-8b` 返回 4,096 维向量。模型切换采用双模型共存：旧模型向量保留，新模型按 `content_hash + model + dimensions` 增量写入。
- 已完成全量 knowledge、syllabus、school profile、academic calendar、admission cutoff、P1 Registration、CCA outcome、CCA ranking、school performance、institution ranking、education statistic、course statistic 域；新模型向量与候选清单均为 63,748 条。
- `go run ./cmd/ragindex --inventory` 可在不调用模型的情况下复核候选覆盖；`--domain` 和 content hash 支持分批恢复。全量完成后已执行 `ANALYZE`，后续可用 `/api/v1/ai/answers` 验证 `embeddingUsed=true`。

## 推荐上线顺序

1. 配置独立 pgvector 库并建立 `rag-migrations`。
2. 先索引 MOE admissions/AEIS/校历/新闻和 syllabus，验证 30 个问题的 Top-k 命中率。
3. 增加结构化 tool：P1、cutoff、CCA、postsecondary、school profile。
4. 增加 query router 和学生上下文过滤。
5. 再做 rerank、缓存、离线评估和专家入口的个性化回答。
