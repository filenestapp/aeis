# 项目交接文档：Singapore Education Navigator（aeis）

交接日期：2026-11-10
状态基准：本文档中的数据量和运行状态来自 2026-11-10 对本机开发环境的实际查询；测试套件在编写本文档时**未重新运行**。

---

## 1. 一页概览

**产品**：面向新加坡家庭的择校、升学规划与学习提升平台。首发人群为 P5–P6 家庭（PSLE 升中学）。

两个闭环通过同一个学生档案连接：

```text
学生档案 → 目标 → 学校/路径方案 → 首要瓶颈 → 诊断/练习 → AI 批改 → 错题复测 → 能力证据 → 回写计划
```

- **公开部分**（无需登录，承担 SEO/GEO 获客）：学校目录与详情、比较、地图、P1 报名、PSLE 截分、校历、新闻、知识/指南、升学路径。
- **私有部分**（家庭范围，多学生）：建档 onboarding、规划、学习中心、错题本、阶段测评、照片批改、家庭协作与通知、运营复核台。
- **商业模式**：B2C 家庭订阅；公共学校研究保持免费。

**技术栈**：Next.js 16 前端 → Go REST API → PostgreSQL；Python 采集器；独立 pgvector RAG 库；Python 题库 OCR/解析流水线。

---

## 2. 架构

```text
公开数据源 ──▶ Python collectors (src/schooldb) ──▶ PostgreSQL: schooldb ◀── Go API (api/) ◀── Next.js (web/)
                                                 └▶ raw_documents + data/raw（SHA-256 原始证据）
SGExam PDF ──▶ scripts/ OCR + 版面解析 v6 ──▶ question_bank_import_stage ──▶ question_bank_items
文本语料 ──▶ api/cmd/ragindex（embedding）──▶ PostgreSQL+pgvector: aeis_ai_vectors ◀── Go rag 包
```

| 目录 | 技术 | 说明 |
| --- | --- | --- |
| `web/` | Next.js 16、React 19、Leaflet、Vitest、Playwright | 约 359 个源文件。`src/app/api/*` 是同源转发层，浏览器不直接访问 Go API |
| `api/` | Go 1.24、chi、pgx、golang-jwt | 约 1.9 万行。入口 `cmd/server`；RAG 索引器 `cmd/ragindex` |
| `db/migrations/` | SQL（57 个） | 主库 schema；容器 `migrate` 服务启动时执行新增的文件；旧 volume 需先 baseline |
| `db/rag-migrations/` | SQL + pgvector | RAG 向量库 schema，独立于业务库 |
| `src/schooldb/` | Python ≥3.11、psycopg、bs4 | 可追溯采集器，CLI 为 `schooldb` |
| `scripts/` | Python（PaddleOCR、pypdfium2） | SGExam 题库抽取、质量门禁、合并、回归测试、批处理 supervisor |
| `docs/` | Markdown | PRD、数据模型、数据源、AI/RAG 设计、QA 记录 |
| `design/prototypes/v1/` | HTML 原型 | V1 页面原型与状态矩阵（开发门禁的依据） |
| `prototype/` | Vite | 早期视觉原型，仅作参考，不在生产链路中 |

### 2.1 Go API 模块（`api/internal/`）

| 包 | 职责 |
| --- | --- |
| `httpapi` | 路由与业务：学校、P1、截分、内容、大纲、校历、地图、PSLE 规划、规划/比较/成长任务、学习中心、错题、批改与申诉、题库、RAG 问答 |
| `auth` | 邮件链接/密码/Google OAuth 登录；有状态 JWT（`sub`/`sid`/`jti`，HS256，每次请求校验 `auth_sessions`） |
| `family` | 家庭、成员、邀请、隐私导出/删除任务、通知与投递 worker |
| `student` | 学生档案与字段级可见性 |
| `rag` | 混合检索（lexical + vector + RRF）、回答生成、翻译 |
| `onemap` | OneMap 凭据与 3 天 token 自动刷新（仅服务端持有） |
| `mailer` | Resend 邮件与中英文模板 |
| `platform` | HTTP 工具、幂等键 |

路由总表见 `api/internal/httpapi/api.go` 中的 `NewWithOptions`；契约见 `api/openapi.yaml`（**注意**：OpenAPI 是否覆盖全部私有路由未核对）。

公共 GET 接口带 `Cache-Control: public, max-age=60`；私有接口一律 `private, no-store`。

### 2.2 核心设计约束（不要破坏）

1. **LLM 不计算数值**：分层、趋势、分数、日期由确定性规则或 SQL 计算；LLM 只做意图理解和解释。
2. **不显示录取概率**：未用真实录取结果校准前，历史截分不等于概率。
3. **未成年人数据默认私密**，私有路由不可被索引。
4. **低置信度 AI 批改不进入掌握度（mastery）**。
5. **题库是内部内容基础设施**，不对学生/家长或公开站露出。现有 `/question-bank` 页面和家庭侧接口是过渡实现，计划移除或限制为运营权限。
6. **学习内容按学生当前年级硬过滤**，诊断不依赖升学目标。
7. **设计先行门禁**：新页面或大改必须先有原型并经 Product/Design/Engineering 评审。
8. 采集只做保守的名称匹配，不确定的改名/合并由人工维护 alias；数量骤降时不应写入空数据。

---

## 3. 本地运行

### 3.1 Docker（全量）

```bash
cp .env.example .env   # 先按第 6 节替换密钥
docker compose up --build
```

- 服务：`postgres`(5432)、`rag-postgres`(5433)、`migrate`、`rag-migrate`、`api`、`web`；`collector` 在 `tools` profile 下按需运行。
- **端口不一致需注意**：compose 默认 API 8080 / Web 3000，而 `.env.example` 设置 `API_PORT=18080`、`WEB_PORT=3101`。以实际 `.env` 为准。
- README 中的采集命令写的是 `--profile collector`，但 compose 实际 profile 名为 `tools`（`Makefile` 中 `make collect` 是正确的）。

### 3.2 分别开发（当前本机使用的方式）

本机使用 Homebrew PostgreSQL（5432），业务库 `schooldb`，RAG 库 `aeis_ai_vectors`（同一实例）。

```bash
# API
set -a; source .env.example; source .env; set +a
cd api && go run ./cmd/server          # 监听 :18080

# Web
cd web && npm install
API_INTERNAL_URL=http://localhost:18080 NEXT_PUBLIC_SITE_URL=http://localhost:3000 npm run dev

# 采集器
python3 -m venv .venv && . .venv/bin/activate && pip install -e '.[dev]'
DATABASE_URL=postgresql://localhost/schooldb schooldb collect moe-schools
```

`AUTH_DEV_MODE=true` 时登录页会直接显示一次性验证链接，无需邮件服务。

### 3.3 测试

命令和测试库的准备见 README“验证”一节；CI 见 `.github/workflows/ci.yml`（2026-12-24 新增，尚无有效运行结果，见 7.1）。Playwright 需要前后端运行：`cd web && npm run e2e`，不在 CI 里。

**不要**对开发库运行测试：采集器测试会 `TRUNCATE` 学校相关的表。2026-12-24 起，Go、采集器和题库合并测试都会拒绝库名不含 `test` 的数据库。当前开发库中有 624 个 users、459 个 students，**推测**大部分是以前的测试残留，未逐一核实。

---

## 4. 数据

### 4.1 数据来源与采集

详见 `docs/sources.md` 与 `docs/data-model.md`。主要来源：MOE SchoolFinder / data.gov.sg、MOE admissions/新闻/校历/教学大纲、National School Games、SchoolMatters、SG Schooling（P1 历史、实时 phase、PV）、SchLah（CCA）、SG School Kaki（幼儿园费用、排名、统计）、SSG 私立院校 GeoJSON 与官网、OneMap。

`schooldb collect <job>` 可用的 job（来自 `src/schooldb/cli.py`）：

```text
moe-schools moe-supplements moe-knowledge moe-knowledge-repair moe-news moe-aeis
moe-primary-syllabus moe-primary-syllabus-analysis
nsg-results nsg-reconcile
schoolmatters-data schoolmatters-demographics schoolmatters-insights schoolmatters-nsg
schoolmatters-nsg-jc schoolmatters-syf schoolmatters-syf-reconcile schoolmatters-syf-videos
sgschooling-cutoffs sgschooling-p1 sgschooling-p1-live sgschooling-pv schlah-cca
kaki-secondary kaki-jc kaki-polytechnics kaki-universities kaki-preschool-fees kaki-statistics-rankings
datagov-postsecondary datagov-private-institutions private-official amity-official
onemap-coordinates reconcile-institution-profiles
sgexam-papers sgexam-pdfs all
```

学校资料变更后的固定顺序：`onemap-coordinates` → `reconcile-institution-profiles`。名称匹配规则变更后运行 `nsg-reconcile`（复用已下载 PDF）。

### 4.2 当前数据状态（2026-11-10 查询）

| 项 | 数值 |
| --- | --- |
| 机构 | 约 725（private 282、primary 204、secondary 193、jc 18、mixed 14、university 6、polytechnic 5 等） |
| 最近一次成功采集 | 2026-08-19（大纲）；P1/SGExam 2026-08-18；MOE 学校主数据 2026-07-12 |
| `crawl_runs` 异常 | 2 条 `running`（2026-07-13 的 `sgexam-pdfs`、`moe-knowledge`，实际早已中断，后续同 job 已成功）；8 条 `failed`（均为 7 月，后续已有成功运行） |
| 题库 | 70,791 题：`accepted` 4,482，`review` 66,309 |
| RAG | 63,748 chunks，72,064 embeddings（`qwen/qwen3-embedding-8b`），17 次索引运行 |

**结论**：公开数据已约 3–4 个月未刷新。2027 年 P1 与截分发布前需要重新跑全部采集，并清理两条僵尸 `running` 记录。

### 4.3 文件数据

- `data/`：**51 GB**，被 `.gitignore` 排除。包括原始网页/PDF（`data/raw`）、OCR 缓存、题目图片（`data/derived/question-bank/assets`，API 通过 `QUESTION_BANK_ASSET_ROOT` 读取）、批处理状态文件。
- `backups/aeis_ai_vectors-before-qwen-20260916.dump`：换用 Qwen embedding 前的 RAG 库备份（84 MB）。
- 交接时需要单独约定这些数据的传输方式，并同时提供 `schooldb` 与 `aeis_ai_vectors` 的 `pg_dump`。

---

## 5. 题库流水线（SGExam）

必读：`docs/question-bank-import.md`、`docs/sgexam-content-quality-20260912.md`。

- 流程：PDF 文本层（pypdfium2）→ 去水印与质量判断 → 弱页走 PaddleOCR（PP-OCRv6）→ 按坐标重建阅读顺序 → 分题 → 独立解析答案页 → 内容门禁 → staging CSV → 合并入库。
- 当前版本：解析器 `sgexam-high-accuracy-v6`，内容门禁 `2026-09-12.1`。合并 SQL 拒绝旧版本输出，v5 回退已禁用。
- 自动导入一律进入 `review`，置信度为 null；人工或来源核验过的记录受保护，不会被自动覆盖；所有变更写入 `question_bank_revision_log`。
- 当前入口：`scripts/stage_validated_question_bank.py`；批处理：`scripts/run_sgexam_batch_supervisor.py`；回归：`scripts/run_regression_v6.py`。
- **运行环境依赖本机**：OCR 使用 FileNest 应用自带的 PaddleOCR venv（`~/Library/Application Support/FileNest/PaddleOCR/venv`）。换机器需要自建等价环境。
- 99% 全正确率目标**尚未被验证**；下一步需要 30–50 份分层抽样、逐题人工核验的评测集（见质量文档的 Next evaluation cycle）。

### 5.1 ⚠️ 常驻后台任务

`~/Library/LaunchAgents/com.aeis.sgexam-question-bank.plist`（源文件 `scripts/sgexam-batch-supervisor.plist`）：

- 登录即启动并在退出后自动重启（`RunAtLoad` + `KeepAlive`），使用 Xcode 自带 Python 3.9，路径写死为当前用户目录。
- 状态文件 `data/exam_question_bank_review_v6_live/supervisor-status.json` 显示 22 个分片已 `completed`，但进程仍常驻。
- 交接前请决定：停用（`launchctl unload ~/Library/LaunchAgents/com.aeis.sgexam-question-bank.plist`）或迁移到服务器调度。

---

## 6. 配置与密钥

所有变量见 `.env.example`。生产必须替换或设置：

| 变量 | 说明 |
| --- | --- |
| `AUTH_DEV_MODE` | 生产必须为 `false` |
| `AUTH_JWT_SECRET`、`AUTH_HASH_PEPPER` | 生产使用独立随机值，不能沿用示例 |
| `SESSION_COOKIE_SECURE` | HTTPS 下设为 `true` |
| `RESEND_API_KEY`、`RESEND_SEND_EMAIL` | 邮件登录/邀请/通知 |
| `GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI` | Google 登录 |
| `ONEMAP_EMAIL`、`ONEMAP_PASSWORD` | 地图服务 |
| `GRADING_MODEL_*` | 兼容 OpenAI 的批改模型；`GRADING_MODEL_ROLLOUT_PERCENT` 控制灰度 |
| `OPENROUTER_API_KEY`、`AI_EMBEDDING_*`、`AI_CHAT_*` | RAG embedding 与问答模型 |
| `RAG_DATABASE_URL` | 未设置或不可连接时，API 会自动关闭向量检索（只记 warning） |
| `AI_PUBLIC_RATE_*`、`AI_PUBLIC_GLOBAL_RATE_*` | 匿名 `/ai/answers` 的按客户端与全局限流（默认每客户端 4 次/分钟、突发 8；全局 60 次/分钟、突发 120）。`/ai/psle-plan` 使用代码内默认值（每客户端 30 次/分钟） |
| `API_ALLOWED_ORIGINS` | 除 `NEXT_PUBLIC_SITE_URL` 外，允许直接向 API 发写请求的浏览器 Origin（逗号分隔）；其他 Origin 的写请求返回 403 |

### 公开接口防护（2026-11-10 新增）

- 限流在 Go 内存中实现（`api/internal/httpapi/request_guards.go`），**单实例有效**；多实例部署需改为共享存储（如 Redis）或在网关层限流。
- 客户端 IP 由 Next.js 通过 `X-Forwarded-For` 转发（`web/src/lib/client-ip.ts`），Go 用 chi `RealIP` 读取。若 Next.js 前面没有覆盖该 header 的可信代理，访客可以伪造它；此时全局上限仍限制总花费。生产部署应让负载均衡器重写 `X-Forwarded-For`。
- compose 中 API 端口只绑定 `127.0.0.1`；浏览器只应经由 web 服务访问 API。

### ⚠️ 密钥安全（交接前必须处理）

1. （内部事项，见私有仓库。）
2. （内部事项，见私有仓库。）
3. `.env` 未被提交（已在 `.gitignore`），但需要通过安全渠道单独交付给接手人。

### 6.x 生产部署（2026-11-10 上线 https://bestschool.sg）

- **服务器与发布步骤**：不在公开仓库中，见私有仓库的交接文档和发布清单。
- **隐私政策与条款**：草稿在 `web/src/lib/legal-content.*.ts`，默认不发布。只有 `web/src/lib/legal-facts.ts` 全部填好，且 `api.env` 和 `web.env` 的 `LEGAL_POLICY_VERSION` 都等于 `web/src/lib/legal-policy.ts` 的版本时才上线，步骤见发布清单第 7 节。本地预览：`LEGAL_DRAFT_PREVIEW=1 npm run dev`，打开 `/zh-SG/privacy`。
- **关注学校与报名提醒**：登录家长在学校页点“关注并提醒”，写入 `school_follows`，并在没有设置过的情况下打开 `plan_deadline` 邮件提醒。API 进程里每小时跑一次 `RunAdmissionReminderWorker`（间隔可用 `ADMISSION_REMINDER_INTERVAL` 调整），对关注了小学的家长，在 `p1_registration_windows` 里每个阶段开放前 7 天和前 1 天各排一封邮件，同一阶段同一提前量只发一次。没有未来的报名窗口时什么都不发；新一年的日期公布后要先跑 sgschooling P1 采集。
- **访问统计**：`web.env` 里设置 `GA_MEASUREMENT_ID`（`G-` 开头）和 `CLARITY_PROJECT_ID` 后重启 web 即生效，不需要重新构建；两个都不设就不加载任何统计。访客点“同意”之前不会加载 GA 或 Clarity，页脚“访问统计设置”可以重新选择。两者只在公开页面、且访客未登录时加载：允许的路径列在 `web/src/lib/analytics-boundary.ts`，不在名单里的页面（登录、注册、邀请、邮箱验证、建档、`/learn` 和所有登录后页面，以及以后新增的页面）一律不加载；从公开页进入这些页面时会强制整页加载，让已加载的脚本停止。漏斗事件：`school_search`、`school_view`、`compare_add`、`compare_view`、`sign_in_start`。注册和关注数不再发给统计工具，直接查 `users` 和 `school_follows`。

---

## 7. 工程状态与已知问题

### 7.1 仓库与流程

- 2026-11-10 起项目根目录是 git 仓库（分支 `main`），2026-12-24 起远程为私有仓库 `github.com/filenestapp/aeis`。`web/` 原为独立仓库，其 8 个提交已合并进根仓库历史（查看：`git log 6969b43^2`）；原 `web/.git` 备份在 `../aeis-web-git-backup-20261110`，确认无误后可删除。`.gitignore` 排除 `data/`、`backups/`、`output/`、`tmp/`、`.env*`（保留 `.env.example`）、QA 截图与构建产物。
- CI 工作流在推送时触发，但 2026-12-24 因 `filenestapp` 账号的 GitHub 账单问题，任务没有启动，尚无有效结果；没有生产部署配置（只有 `compose.yaml` 与各 Dockerfile）。
- `db/migrations/` 有两个 `033_*`（`033_repair_private_institution_coordinates.sql`、`033_saved_comparisons.sql`），执行顺序依赖文件名排序，后续新增迁移从 `060` 开始编号。
- `web/README.md` 仍是 create-next-app 模板。
- `web/AGENTS.md`：本项目使用的 Next.js 16 存在破坏性变更，改代码前先读 `web/node_modules/next/dist/docs/`。
- 工作区遗留：`tmp/`（362 MB OCR 实验）、`build/`、`src/*.egg-info`、多处 QA 截图、`.artifacts/`、`artifacts/`。

### 7.2 产品/功能遗留（来自 `docs/local-learning-qa-2026-10-05.md` 等）

- P5 English 诊断不可用：没有已发布的 P5 English 学习内容。
- 部分英语 OCR 题目文本不完整或有杂字；题量不能作为质量证明。
- 模拟考刷新后答案和截止时间保留，但会回到第 1 题。
- 照片批改仍为临时结果，未做真实手写样本和手机拍照评测。
- `/question-bank` 家庭侧入口需按产品决定移除或限制为运营权限。
- 未决产品决策（`decision-log.md`）：D-003 模型供应商与数据地区、D-004 学生独立使用最低年龄、D-005 教师角色、D-006 作文是否自动计分。

### 7.3 建议的接手优先级

1. （内部事项，见私有仓库。）
2. 处理 launchd 常驻任务；导出两个数据库与 `data/` 的交付方案。
3. 在干净环境中跑通第 3.3 节全部测试并记录结果，建立 CI。
4. 刷新全部采集数据，清理僵尸 `crawl_runs`。
5. 限制 `/question-bank`；推进题库评测集与 review 队列（66k 待审）。
6. 生产化：认证配置、HTTPS cookie、邮件/OAuth、部署与监控（`crawl_runs.status`、记录数、raw hash 突变告警）。

---

## 8. 文档阅读顺序

1. `README.md`、`PRODUCT.md`、`DESIGN.md`
2. `docs/prd-student-growth-and-education-planning-platform/README.md` → `prd.md` → `decision-log.md`
3. `docs/data-model.md`、`docs/sources.md`
4. `docs/ai-native-product.md`、`docs/ai-native-implementation.md`
5. `docs/prd-…/learning-center.md`、`docs/learning-evidence-and-photo-grading.md`
6. `docs/question-bank-import.md`、`docs/sgexam-content-quality-20260912.md`
7. `docs/rag-vectorization-expert-architecture-2026-09-16.md`、`docs/rag-localization.md`
8. `docs/prd-…/implementation-traceability.md`、`sprint-0x-implementation-status.md`
9. `docs/local-learning-qa-2026-10-05.md`（最近一次端到端验证）
