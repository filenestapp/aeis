# 数据源分析

分析日期：2026-07-12。

## MOE SchoolFinder / data.gov.sg

SchoolFinder 是动态页面，适合人工查询当前学校资料。MOE 在 data.gov.sg 的 **School Directory and Information** collection（id `457`）提供五个结构化数据集。本工具直接使用官方 API，避免依赖易变化的前端 DOM。

## MOE admissions, calendar and news knowledge base

`moe-knowledge` reads the official MOE sitemap and stores all canonical pages below the official admissions routes, plus the academic calendar page and its structured events. `moe-news` records the public MOE News search entry point and uses the same official sitemap to retrieve every canonical `/news/` article. Both jobs retain the document text for search and only download an article again when its sitemap modification timestamp changes.

- 结构：CKAN-compatible JSON API；一次请求取回每个数据集的全部记录，并校验返回行数与官方 `total` 相等。
- 当前覆盖：General information（337 所）、Subjects Offered（14,718 条有效结果）、当前 CCAs（7,163 条）、MOE Programmes（80 条）、ALP/LLP Distinctive Programmes（各 284 条）。均为当前年度 snapshot，不是完整历史维表。
- 数据集 id：General `d_688b934f82c1059ed0a6993d2a829089`；Subjects `d_f1d144e423570c9d84dbc5102c2e664d`；CCAs `d_9aba12b5527843afb0b2e8e4ed6ac6bd`；MOE Programmes `d_b0697d22a7837a4eddf72efb66a36fc2`；Distinctive Programmes `d_db1faeea02c646fa3abccfa5aba99214`。
- 优点：官方、字段稳定、一次请求可取全量。
- 限制：该 dataset 没有可靠的 MOE school code 字段；跨来源主要依赖保守名称 alias。

## MOE primary curriculum syllabuses

- `moe-primary-syllabus` reads the official [Primary curriculum syllabuses](https://www.moe.gov.sg/primary/curriculum/syllabus) page and treats every currently listed PDF as part of the page snapshot. This includes the historical versions and cross-level documents that MOE links from the primary page.
- The page is rendered through Next.js RSC rather than ordinary server HTML. The collector decodes the RSC payload, canonicalises links (including CMS paths containing spaces), de-duplicates URLs, and verifies each response starts with a PDF signature.
- Every PDF is retained as a SHA-256 named file under `data/raw/moe` and as a `raw_documents` row. Extracted text is stored in `syllabus_documents`; page-aware chunks with PostgreSQL full-text and trigram indexes are stored in `syllabus_chunks` (so Chinese phrase search remains usable without a language-specific tokenizer).
- `moe-primary-syllabus-analysis` marks the newest imported document for each subject as current and materialises Primary 1-6 coverage. It uses explicit document wording where available (for example Primary 3-6 Science, common P1-4 Mathematics, Standard/Foundation P5-6 Mathematics and Foundation English P5-6), and records an evidence method, confidence and rationale for every inferred mapping.
- Chunk-level grade mappings parse explicit numeric and word-form ranges such as `P3-P4` and `Primary One to Six`. General sections inherit the verified document scope with lower confidence. The public API can therefore filter both document cards and searchable content by subject, grade, programme and current/history status without discarding the original PDF.
- `syllabus_question_matches` is the join point for later lexical, embedding, expert-review, or AI matching to imported question-bank items. Collection does not invent matches when no matching job has run.

## Coordinates and institution identity

- `onemap-coordinates` uses the authenticated OneMap search API to backfill only coordinates inside Singapore's latitude/longitude bounds. It prefers postal-code and address searches, records the OneMap document as evidence, and never replaces an existing valid coordinate.
- `reconcile-institution-profiles` handles source rows that are abbreviations, affiliated-school labels, spelling variants, or historical imports. It copies a current MOE profile onto a high-confidence alias row, keeps the alias's own source facts, and records `profileAliasOf`, `profileAliasName`, and `profileAliasMatch` in `extra_json`.
- Combined competition rows, historical closed schools, and rows that name two schools remain unresolved instead of being assigned an invented location. This distinction is intentional: a missing current profile is different from a valid school with a missing field.
- Future collectors resolve a previously reconciled alias back to the current institution ID through `Database.institution`, preventing new source rows from creating another duplicate.

## Private education institution profiles

- SSG's [Private Education Institutions GeoJSON](https://data.gov.sg/datasets/d_563451336616abdf5b2c36472c2afd8b/view) provides the registered private institution location snapshot, including the published address, postal code, website and coordinates. It is a registry/location source, not a uniform course or admissions catalogue.
- `private-official` reads each listed public official homepage without authentication, captcha bypass or restricted-page access. It stores the page title and description, public JSON-LD telephone/email/address fields when present, and same-site links grouped as programmes, admissions, contact, and about/accreditation. The page records explicit `ok`, `unreachable`, or `not_listed` status rather than inventing missing details. Run `schooldb collect private-official` to refresh this enrichment.
- The Amity Global Institute detail page additionally uses the institution's official public website for its current campus address, nearest MRT description and programme directory links. Run `schooldb collect amity-official` to refresh that profile; programme pages remain linked to the official site so current fees, intake dates and entry requirements are not duplicated as stale records.
- MOE-only metrics such as P1 registration, school COP, MOE CCA and National School Games are not applicable to every private education institution and are not filled with substitute data.

## National School Games (NSG)

- 站点地图是可视化导航而非 XML sitemap。赛事结果在 `Results` 模块中以分页卡片提供；每张卡片的 `post_id` 可取得赛事详情对话框和附件列表。
- 采集范围：Primary (`SPSSC`) 与 Secondary / JC / CI (`SSSC`) 的所有公开赛事结果卡片，以及每项赛事下公开的 PDF 附件。
- 关联方式：从 PDF 的文本层提取学校的**官方完整名称**，写入学校—赛事—附件的关联表。不会使用第三方短别名，以避免同名或近名学校的错误关联。
- 展示含义：学校出现在官方赛事资料中的“赛事记录”表示关联出现，可能是赛程、分组、矩阵表或结果；它不自动等同于获奖、名次或 CCA 排名。只有具备统一、可验证的名次字段时才应另行写入成绩表。
- 容错与恢复：每个结果页单独提交；历史附件若返回 404，会被标为不可用并继续。已下载 PDF 可以通过 `nsg-reconcile` 在本地重建名称关联。

## SG Schooling

- P1：`/year/{YYYY}/`，页面提供 2009–2026 年切换；主表按学校分组，每个学校有 Vacancy / Applied / Taken 三行和各 registration phase 列。Taken 单元格还可能含 balloting 距离/公民身份备注。
- 中学 COP：`/secondary/cop/`，表头为 IP、PG3、PG2、PG1；affiliated 值通过同一 cell 内的 `<br>` 分成第二行。
- JC COP：`/jc/cop/`，表头为 Science/IB、Arts、Commerce。
- 限制：COP URL 没有年份路径，collector 从页面 title 读取年份；旧年份需由其他历史页补齐。

## SchLah

站点为静态导出的 Next.js 页面，结构化内容位于 `<script id="__NEXT_DATA__">`。

- P1 admissions payload 含 `sortedSchools[].p1Registration`。
- CCA 三类页面分别为 Sports & Games、Youth Festival Arts、Uniformed Groups Unit Recognition；payload 同时含聚合 `rank` 和逐项 `outcomes`。
- CCA outcomes 字段包括 year、activity、award、gender、region、division。当前聚合榜单标题为 2019，并说明使用 2015–2019 赛果。
- 限制：聚合排名是 SchLah 的分析结果，不应标成 MOE 官方排名；页面历史覆盖目前截止 2019。

## School Matters SG

- 公开 sitemap 覆盖学校检索、2023–2026 中学 COP、2023–2025 JC COP、P1 vacancies / balloting、DSA、开放日、学校比较、教育新闻和国际学校页面。
- 已验证的公开 API 字段包括：中学 IP / PG3 / PG2 / PG1 COP（以及 affiliated 区间）；JC Science / Arts / Commerce L1R5 区间；P1 2C 的 vacancy、applied、taken 与成功率；按学校汇总的 PSLE 成绩区间、样本规模、比例与 top-10 平均 AL；以及可分页的 SYF 学校赛果。
- Insights 完整范围（不含教育新闻）：SYF 赛果与公开演出视频元数据、NSG 2023–2025 全部运动项目／年份／赛项／学校名次、PSLE 学校级汇总指标，以及 population demographics 页面中的 Census 2020 分区年龄结构和需求指标。需要登录的 cohort analysis 是个人学生档案功能，不属于公开数据，明确排除。
- 合并策略：COP 进入 `admission_cutoffs`，P1 进入 `p1_registration`，PSLE 汇总洞察进入 `school_performance_insights`，SYF 赛果进入 `cca_outcomes`，NSG 名次进入 `school_nsg_placements`，公开视频元数据进入 `syf_performance_videos`，分区人口数据进入 `district_demographics`。MOE 当前学校资料仍优先于第三方档案资料。
- 采集边界：站点 robots 对自动发现仍排除 `/api/`；本项目仅因本任务获得用户明确授权，调用页面自身使用的公开只读 tRPC 查询，不绕过登录、访问控制或验证码。collector 将请求间隔提高到约每分钟 10 次，并只保留已验证的聚合数据；不采集需要登录的家长评论、个人资料或学生成绩明细。

## SGSchoolKaki

Next.js 服务端渲染页面，核心表格已出现在初始 HTML，无需浏览器执行 JavaScript。

- Secondary：`/psle-trends` 是 2021–2025 的学校 × 年份表。
- JC：`/rankings/jc-historical` 是 2019–2026 的学校/stream × 年份表。
- University：`/{nus|ntu|smu}-igp-historical` 是 2014/15–2025/26 的课程 × 年份表；每年包含 grade、RP90、RP70、GPA、intake 五项。
- 限制：大学 IGP 通常代表 intake grade profile，而非保证录取的硬性“截分点”；数据库使用 `IGP_10TH_PERCENTILE` 标识，不把它误称为绝对门槛。

## 采集政策

四站 `robots.txt` 在分析时均允许采集公开页面；SGSchoolKaki 的 `/api/` 由本任务获得明确授权后仅用于下方的只读学前目录快照。默认每个 run 的请求间隔为 1 秒，不绕过登录、验证码或访问控制。上线定时任务前仍应复核各站最新 Terms、robots 和数据再发布许可。

### SGSchoolKaki preschool fee collector

`kaki-preschool-fees` uses the public `/api/preschools/centres` response as its completeness boundary. The snapshot currently contains 1,902 centre records across AOP, POP, Partner EYC, MOE Kindergarten, private and upcoming schemes. It stores centre identity, address and coordinates, operator/scheme, programme list, published minimum Singapore-Citizen monthly fee, and per-programme vacancy status.

The optional `--details` flag follows each centre's public detail URL and parses programme/session fees for Singapore Citizens, PRs and foreigners, subsidy-adjusted SC values, GST context, registration/deposit charges and optional recurring items. Detail-page requests are best effort because the site may return a browser challenge for high-volume HTML requests; a blocked detail page does not discard the complete API snapshot. The source document and crawl run are retained for every API response and detail page.

The same collector attempts the public childcare-subsidy calculator page and writes income-tier additional subsidy rows when the page is available. A missing or challenged calculator page leaves the centre data intact and is visible through the absence of rows in `preschool_subsidy_rates`, rather than inventing a rate.

### SGSchoolKaki statistics and rankings

`kaki-statistics-rankings` reads the SGSchoolKaki sitemap, then follows every public `/rankings/` and `/statistics/` page. Ranking tables are expanded into `institution_rankings`: each school keeps its page rank, ranking year, stream metric (secondary IP/G3/G2/G1 or JC Science/Arts/IB), displayed COP text, and area. Historical JC and comparison tables are kept as separate ranking categories so a COP change is not confused with a current rank.

Statistic pages are stored in `education_statistics`. Schema.org `Dataset.variableMeasured` values, HTML data tables, and labelled statistic cards are retained with the page slug, year when stated, unit, raw display value, and any SingStat dataset URL. This preserves source-specific definitions (for example, preschool participation, P1 intake, education expenditure, and graduate salary) instead of merging unlike measures into one ranking.

The sitemap is the discovery boundary; if it is unavailable, the collector falls back to the currently known secondary/JC ranking pages and core enrollment/pathway/statistics pages. A page that returns an upstream error is skipped and does not erase an earlier snapshot.
