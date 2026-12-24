# 数据库操作：迁移、备份与恢复校验

适用于两个库：业务库（本地 `schooldb`，生产 `bestschool`）和 RAG 向量库（本地 `aeis_ai_vectors`，生产 `bestschool_vectors`）。

**状态（2026-12-24）**：以下脚本只在本机的临时数据库上验证过（业务库 PostgreSQL 16，RAG 库 PostgreSQL 14 + pgvector）。尚未在开发库、生产库或 PostgreSQL 18 上运行。

## 1. 迁移

`db/migrate.sh`（业务库）和 `db/rag-migrate.sh`（RAG 库）按文件名顺序执行尚未执行过的文件，每个文件只执行一次。

| 命令 | 作用 |
| --- | --- |
| `db/migrate.sh` | 执行待执行的迁移 |
| `db/migrate.sh status` | 列出每个文件的状态，不改动数据库 |
| `db/migrate.sh baseline --through 文件名` | 把该文件及之前的文件登记为已执行，**不运行** SQL |

```bash
DATABASE_URL=postgresql://localhost/mydb MIGRATIONS_DIR=db/migrations db/migrate.sh status
```

RAG 库使用 `RAG_DATABASE_URL` 和 `RAG_MIGRATIONS_DIR=db/rag-migrations`，命令相同。

规则：

- 记录保存在原有的 `schema_migrations` 表（RAG 库为 `rag_schema_migrations`），新增 `filename` 和 `checksum`（SHA-256）两列。
- 每个文件和它的记录在同一个事务里提交；出错时回滚该文件并停止，之前的文件保留。`053_sgexam_review_provenance.sql` 自带 `BEGIN/COMMIT`，所以单独执行，记录紧随其后写入。
- 已执行的文件内容如果变了，会在执行任何 SQL 之前报错。要改表结构就新增迁移文件，不要改旧文件。
- 新迁移仍要像现有文件一样在末尾写入自己的 `version`。
- 同一时间只允许一个迁移进程运行。

### 已有数据库要先做一次 baseline

在这个机制之前迁移过的库（本地开发库、已有的 Docker volume、生产库）没有校验和。直接运行会停下并提示，不会执行任何 SQL。**baseline 不会自动发生**。

1. 先备份（见第 2 节）。
2. `status`：`untracked` 表示库里有执行记录但没有校验和，`pending` 表示库里没有执行记录。
3. 确认最后一个真正执行过的文件，然后 `baseline --through 那个文件`。如果范围内有库里没有记录的文件，命令会拒绝；只有人工核对过对应的表和列确实存在时，才加 `--allow-unrecorded`。
4. 再次 `status`，确认剩下的 `pending` 正是要执行的，然后运行迁移。

生产库预计是 `baseline --through 058_fix_swapped_cca_columns.sql`，之后只执行 `059_school_follows.sql`。这来自交接文档的描述，**没有在生产上核对**，以 `status` 的输出为准。baseline 之后 `020_identity_family.sql` 不会再执行，因此不需要 pgcrypto。

Docker：`docker compose run --rm migrate baseline --through 文件名`。

## 2. 备份

```bash
DATABASE_URL=postgresql://localhost/mydb db/backup.sh backups/2026-12-24 schooldb
```

RAG 库同样用 `DATABASE_URL` 传入它的地址，标签换成 `vectors`。每次生成三个文件（仅当前用户可读）：

- `.dump`：`pg_dump` custom 格式
- `.counts`：每张表的精确行数，与 dump 取自同一个快照，应用正在写入时也一致
- `.sha256`：dump 的校验和

`pg_dump` 的主版本不能低于服务器（生产是 PostgreSQL 18）。失败时不会留下文件。备份包含家庭和学生资料，不要放进仓库或公开存储，也不要只留在数据库所在的那台机器上。

密码不要写在命令行里，用 `~/.pgpass`（权限 600）。

## 3. 恢复校验

```bash
RESTORE_ADMIN_URL=postgresql://localhost/postgres db/restore-check.sh backups/2026-12-24/schooldb-<时间>.dump
```

脚本核对校验和，新建一个 `restore_check_<时间>_<进程号>` 库，恢复并逐表比较行数。成功后删除这个临时库，失败则保留并打印库名。它不会写入任何已有的库。

- 目标服务器的主版本不能低于备份来源，RAG 备份还需要目标服务器装有 pgvector。
- 账号需要 `CREATEDB` 权限，并能创建备份中的扩展。
- 建议不在生产服务器上做，避免占用磁盘和内存。
- 行数一致说明数据完整恢复，不代表逐字段比对过。

## 4. 真正需要恢复时

1. 停止写入（停 API 服务）。
2. 对选定的备份运行恢复校验。
3. 恢复到一个**新名字**的库：`createdb 新库名`，再 `pg_restore --exit-on-error --no-owner --no-privileges -d 新库名 文件.dump`。
4. 把应用的数据库地址改为新库，启动并检查。旧库保留到确认无误为止。
