# Singapore Education Navigator

面向新加坡家长与学生的学校资料、升学规划和可追溯数据平台。生产架构为 Next.js App Router 前端、Go API、PostgreSQL；Python 采集器负责同步 MOE SchoolFinder、National School Games、SG Schooling、SchLah 与 SG School Kaki 的公开资料。

## 架构

```text
公开数据源 → Python collectors → PostgreSQL ← Go REST API ← Next.js 网站
                                  ↘ raw_documents / 来源证据
```

- `web/`：Next.js 16、TypeScript、服务端渲染、动态 metadata、JSON-LD、sitemap 与 robots
- `api/`：Go + chi + pgx，提供学校列表、详情与统计接口
- `db/migrations/`：PostgreSQL schema、约束、索引和搜索扩展
- `src/schooldb/`：可追溯 Python 采集器
- `prototype/`：早期交互视觉原型，保留作设计参考

### OneMap map services

OneMap is integrated in the Go API layer. The API keeps OneMap credentials and the three-day access token on the server, refreshes the token before expiry, and exposes the website-facing endpoints below:

- `/api/v1/maps/search` and `/api/v1/maps/reverse-geocode`: address search and reverse geocoding
- `/api/v1/maps/route` and `/api/v1/maps/barrier-free-route`: walking, driving, public transport, cycling, and barrier-free routes
- `/api/v1/maps/nearby`: nearby MRT/LRT stations and bus stops
- `/api/v1/maps/coordinates`, `/api/v1/maps/themes`, and `/api/v1/maps/planning-areas`: coordinate conversion, thematic layers, and planning areas
- `/api/v1/maps/static`: static PNG maps

Required server environment variables are `ONEMAP_EMAIL` and `ONEMAP_PASSWORD`; `ONEMAP_BASE_URL` defaults to `https://www.onemap.gov.sg`. The Next.js app uses a same-origin `/api/maps/*` forwarding route for browser requests, while all OneMap authentication remains in Go.

If a database was populated before the GeoJSON coordinate-order fix, apply `db/migrations/033_repair_private_institution_coordinates.sql` or run the normal migration process before opening the map. The migration only swaps rows identified as private education institutions with an impossible Singapore latitude/longitude range.

## 一键本地运行

复制环境变量并启动服务：

```bash
cp .env.example .env
docker compose up --build
```

打开 `http://localhost:3000`。API 健康检查为 `http://localhost:18080/healthz`。首次启动会自动执行 PostgreSQL migrations；采集器按需运行：

```bash
docker compose --profile collector run --rm collector collect moe-schools
docker compose --profile collector run --rm collector collect moe-supplements
docker compose --profile collector run --rm collector collect moe-knowledge
docker compose --profile collector run --rm collector collect moe-news
docker compose --profile collector run --rm collector collect moe-primary-syllabus
docker compose --profile collector run --rm collector collect moe-primary-syllabus-analysis
docker compose --profile collector run --rm collector collect nsg-results
docker compose --profile collector run --rm collector collect all
```

## 分别开发

数据库：

```bash
createdb schooldb
psql postgresql://localhost/schooldb -f db/migrations/001_init.sql
psql postgresql://localhost/schooldb -f db/migrations/002_search.sql
```

采集器：

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install -e '.[dev]'
DATABASE_URL=postgresql://localhost/schooldb schooldb collect moe-schools
DATABASE_URL=postgresql://localhost/schooldb schooldb collect moe-supplements
DATABASE_URL=postgresql://localhost/schooldb schooldb collect moe-knowledge
DATABASE_URL=postgresql://localhost/schooldb schooldb collect moe-news
DATABASE_URL=postgresql://localhost/schooldb schooldb collect moe-primary-syllabus
DATABASE_URL=postgresql://localhost/schooldb schooldb collect moe-primary-syllabus-analysis
DATABASE_URL=postgresql://localhost/schooldb schooldb collect moe-knowledge-repair
DATABASE_URL=postgresql://localhost/schooldb schooldb collect nsg-results
# SGSchooling: P1 registration history for the selected years.
DATABASE_URL=postgresql://localhost/schooldb schooldb collect sgschooling-p1 --years 2024-2026
# SGSchooling: current P1 registration calendar, live phase snapshot and current-year vacancies.
DATABASE_URL=postgresql://localhost/schooldb schooldb collect sgschooling-p1-live
# SGSchooling: local Parent Volunteer school list snapshot.
DATABASE_URL=postgresql://localhost/schooldb schooldb collect sgschooling-pv
# SGSchoolKaki: full preschool directory snapshot (API summary, fees, vacancy and programmes)
DATABASE_URL=postgresql://localhost/schooldb schooldb collect kaki-preschool-fees
# Optional: also attempt per-centre programme/session/citizenship fee tables.
# Detail pages can be skipped by the upstream browser challenge; the API snapshot remains complete.
DATABASE_URL=postgresql://localhost/schooldb schooldb collect kaki-preschool-fees --details --limit 100
# SGSchoolKaki: rankings (secondary / JC COP) and all statistic pages listed in its sitemap
DATABASE_URL=postgresql://localhost/schooldb schooldb collect kaki-statistics-rankings
# Official Amity Global Institute profile and programme directory
DATABASE_URL=postgresql://localhost/schooldb schooldb collect amity-official
# Public official homepage enrichment for all private education institutions
DATABASE_URL=postgresql://localhost/schooldb schooldb collect private-official
# OneMap coordinate backfill for institutions without valid Singapore coordinates
DATABASE_URL=postgresql://localhost/schooldb schooldb collect onemap-coordinates
# Reconcile historical/source aliases with current MOE institution profiles
DATABASE_URL=postgresql://localhost/schooldb schooldb collect reconcile-institution-profiles
```

Go API：

```bash
set -a; source .env.example; source .env; set +a
cd api
go run ./cmd/server
```

Next.js：

```bash
cd web
npm install
API_INTERNAL_URL=http://localhost:18080 NEXT_PUBLIC_SITE_URL=http://localhost:3000 npm run dev
```

## 主要接口

- `GET /healthz`
- `GET /api/v1/stats`
- `GET /api/v1/schools?q=&level=&limit=&offset=`
- `GET /api/v1/schools/{slug}`
- `POST /api/v1/auth/challenges`
- `POST /api/v1/auth/challenges/verify`
- `GET /api/v1/session`
- `POST /api/v1/auth/logout`

登录使用有状态 JWT。JWT 包含 `sub`、`sid` 与 `jti` 并使用 HS256 签名；每次访问仍会检查 PostgreSQL `auth_sessions` 状态，因此退出、封禁或撤销设备后可立即失效。开发模式会在登录页面显示一次性验证链接；生产环境必须接入邮件/OIDC provider，并使用独立密钥和 pepper，不能沿用示例值。

接口契约见 [`api/openapi.yaml`](api/openapi.yaml)。

## SEO 与 GEO

页面输出可索引的服务端 HTML，并为首页、学校目录、学校详情和升学指南配置独立 canonical、标题和描述。学校详情使用 `EducationalOrganization` 与 `BreadcrumbList`，指南使用 `Article`、`FAQPage` 与 breadcrumb JSON-LD；结构化数据与页面可见内容保持一致。

`robots.txt`、XML sitemap、Open Graph 和 manifest 已内置。页面按年份表达数据并解释不同升学指标的含义。

## 验证

```bash
# 一次性准备：测试专用库，库名必须包含 test 这个词
createdb schooldb_test && createdb schooldb_test_py
for db in schooldb_test schooldb_test_py; do
  DATABASE_URL=postgresql://localhost/$db MIGRATIONS_DIR=db/migrations db/migrate.sh
done
pip install -e '.[dev,question-bank]'

(cd api && TEST_DATABASE_URL=postgresql://localhost/schooldb_test go test ./...)
TEST_DATABASE_URL=postgresql://localhost/schooldb_test_py python -m pytest tests -q
TEST_DATABASE_URL=postgresql://localhost/schooldb_test_py python -m pytest scripts/tests -q -m 'not private_corpus'
(cd web && npm run lint && npm test && npm run build && npx tsc --noEmit)
```

采集器测试会清空学校相关的表，Go 测试会写入用户数据，所以两者都拒绝库名不含 `test` 的数据库。设置 `TEST_DATABASE_ADMIN_URL`（以及可选的 `TEST_RAG_DATABASE_ADMIN_URL`，指向装有 pgvector 的服务器）后，`tests/test_db_tools.py` 还会验证迁移、备份和恢复脚本。

`private_corpus` 标记的 21 个题库测试需要不在仓库里的 `data/` 试卷语料；改动解析器前，在有语料的机器上去掉 `-m` 参数运行。

数据库迁移、备份与恢复见 [数据库操作](docs/database-operations.md)。

生产采集应监控 `crawl_runs.status`、每次 records 数量与 raw document hash；数量突降应按上游结构变化告警，不应写入空数据。更新学校名称关联规则后，执行 `schooldb collect nsg-reconcile`，可直接用已下载的赛事 PDF 重建关联，无需重新下载。学校资料变更后依次执行 `schooldb collect onemap-coordinates` 与 `schooldb collect reconcile-institution-profiles`，前者只写入有效的新加坡坐标，后者只复制已确认的 MOE 档案并保留 `profileAliasOf` 来源标记。

更多说明见 [数据模型](docs/data-model.md) 与 [数据源分析](docs/sources.md)。
