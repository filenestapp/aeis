"use client";

import Link from "next/link";
import { ArrowRight, BookOpen, Buildings, Check, GraduationCap, MapPin, MagnifyingGlass, Scales, Sparkle, Student, X } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import type { School } from "@/lib/api";
import styles from "./public-school-directory.module.css";

type StageFilter = { value: string; label: string; icon: typeof BookOpen };

const levelNames: Record<string, string> = {
  primary: "小学",
  secondary: "中学",
  jc: "JC",
  polytechnic: "Poly",
  university: "大学",
  mixed: "混合学段",
};

const stageFilters: StageFilter[] = [
  { value: "", label: "全部阶段", icon: Sparkle },
  { value: "primary", label: "小学", icon: BookOpen },
  { value: "secondary", label: "中学", icon: Buildings },
  { value: "jc", label: "JC", icon: GraduationCap },
  { value: "polytechnic", label: "Poly", icon: GraduationCap },
  { value: "university", label: "大学", icon: Student },
];

function queryHref(query: string, level: string, next: { q?: string; level?: string; page?: number } = {}) {
  const params = new URLSearchParams();
  const nextQuery = next.q ?? query;
  const nextLevel = next.level ?? level;
  if (nextQuery) params.set("q", nextQuery);
  if (nextLevel) params.set("level", nextLevel);
  if (next.page && next.page > 1) params.set("page", String(next.page));
  const value = params.toString();
  return value ? `/schools?${value}` : "/schools";
}

function compareHref(slugs: string[]) {
  const params = new URLSearchParams();
  slugs.forEach((slug) => params.append("school", slug));
  return `/compare?${params.toString()}`;
}

function latestReference(school: School) {
  if (school.latestCutoff === undefined || school.latestCutoff === null) return "暂未整理参考区间";
  return `${school.latestCutoff}${school.latestCutoffYear ? ` · ${school.latestCutoffYear}` : " · 最新参考"}`;
}

function display(value: string | number | undefined) {
  return value === undefined || value === "" ? "待确认" : String(value);
}

export function PublicSchoolDirectory({ schools, total, query, level, page, limit }: Readonly<{ schools: School[]; total: number; query: string; level: string; page: number; limit: number }>) {
  const [compareSlugs, setCompareSlugs] = useState<string[]>([]);
  const visibleRange = total === 0 ? "暂无匹配学校" : `${(page - 1) * limit + 1}–${Math.min(page * limit, total)} / ${total}`;
  const selectedSchools = useMemo(() => schools.filter((school) => compareSlugs.includes(school.slug)), [compareSlugs, schools]);

  function toggleCompare(slug: string) {
    setCompareSlugs((current) => current.includes(slug) ? current.filter((item) => item !== slug) : current.length < 3 ? [...current, slug] : current);
  }

  return <section className={styles.directory} aria-labelledby="directory-results-title">
    <div className={styles.searchPanel}>
      <div className={styles.searchLead}>
        <span className={styles.searchIcon}><MagnifyingGlass size={24} weight="bold" /></span>
        <div><p className="eyebrow">PUBLIC SCHOOL FINDER</p><h2>先说你在意什么，再缩小选择</h2><p>公开查看学校资料、历年参考和路径信息；需要保存或结合孩子情况分析时，再创建家庭档案。</p></div>
      </div>
      <form action="/schools" method="get" className={styles.searchForm} role="search">
        <label htmlFor="school-query">搜索学校、地区或关键字</label>
        <div className={styles.searchInputRow}><input id="school-query" name="q" defaultValue={query} placeholder="例如 Ai Tong、Bishan、女子学校" /><button type="submit">开始查找 <ArrowRight size={17} /></button></div>
      </form>
      <div className={styles.stageFilters} aria-label="教育阶段">
        {stageFilters.map((filter) => { const Icon = filter.icon; const active = filter.value === level; return <Link href={queryHref(query, level, { level: filter.value, page: 1 })} className={active ? styles.stageActive : styles.stageButton} aria-current={active ? "page" : undefined} key={filter.value}><Icon size={17} weight="duotone" />{filter.label}</Link>; })}
      </div>
    </div>

    <div className={styles.directoryLayout}>
      <div className={styles.resultsColumn}>
        <div className={styles.resultsHeading}><div><p className="eyebrow">公开学校目录</p><h2 id="directory-results-title">{level ? `${levelNames[level] ?? level}学校` : "全部学校"}</h2><p>{visibleRange}{query ? ` · 名称包含“${query}”` : ""}</p></div><span className={styles.resultBadge}><Sparkle size={15} />无需登录</span></div>

        {schools.length > 0 ? <div className={styles.schoolList}>
          {schools.map((school) => {
            const isSelected = compareSlugs.includes(school.slug);
            const isDisabled = compareSlugs.length >= 3 && !isSelected;
            return <article className={styles.schoolCard} key={school.id}>
              <div className={styles.cardAccent} aria-hidden="true" />
              <div className={styles.cardBody}>
                <div className={styles.cardTop}><span className={styles.publicTag}>公开资料</span><span>{levelNames[school.level] ?? school.level}</span>{school.latestCutoff !== undefined && <strong>参考 {school.latestCutoff}</strong>}</div>
                <h3><Link href={`/schools/${school.slug}`}>{school.name}</Link></h3>
                <div className={styles.metaChips}><span><MapPin size={15} weight="duotone" />{display(school.planningArea)}</span><span>{display(school.ownershipType)}</span><span>{display(school.gender)}</span></div>
                <dl className={styles.facts}><div><dt>历年参考</dt><dd>{latestReference(school)}</dd></div><div><dt>学校位置</dt><dd>{display(school.address || school.postalCode)}</dd></div><div><dt>特色路径</dt><dd>{school.integratedProgramme ? "Integrated Programme" : school.sap ? "SAP / 双语" : "打开详情查看"}</dd></div></dl>
                <div className={styles.cardFooter}><Link href={`/schools/${school.slug}`} className={styles.detailLink}>查看完整资料 <ArrowRight size={16} /></Link><button type="button" className={isSelected ? styles.compareSelected : styles.compareButton} disabled={isDisabled} aria-pressed={isSelected} onClick={() => toggleCompare(school.slug)}>{isSelected ? <Check size={16} weight="bold" /> : <Scales size={16} weight="duotone" />}{isSelected ? "已加入比较" : isDisabled ? "已选满 3 所" : "加入比较"}</button></div>
              </div>
            </article>;
          })}
        </div> : <div className={styles.emptyState}><Sparkle size={26} weight="duotone" /><div><h3>还没有匹配到学校</h3><p>先保留一个条件，或者切换教育阶段；系统不会静默放宽你的筛选。</p><div className={styles.emptyActions}><Link href="/schools">查看全部学校 <ArrowRight size={15} /></Link>{query && <Link href={queryHref(query, level, { q: "", page: 1 })}>清除名称搜索 <X size={15} /></Link>}</div></div></div>}

        {total > limit && <nav className={styles.pagination} aria-label="学校目录分页"><span>第 {page} / {Math.ceil(total / limit)} 页</span><div>{page > 1 && <Link href={queryHref(query, level, { page: page - 1 })}>← 上一页</Link>}{page * limit < total && <Link href={queryHref(query, level, { page: page + 1 })}>下一页 →</Link>}</div></nav>}
      </div>

      <aside className={styles.conversionColumn}>
        <div className={styles.guideCard}><Sparkle size={23} weight="duotone" /><p className="eyebrow">从公开资料到家庭决定</p><h2>比较 2–3 所，再决定下一步</h2><p>公开数据帮你看懂差异；建立学生档案后，系统才会把阶段、目标和学习瓶颈连成可执行计划。</p><ul><li><Check size={16} weight="bold" />保存比较与候选清单</li><li><Check size={16} weight="bold" />按孩子情况解释适配点</li><li><Check size={16} weight="bold" />接收报名与升学提醒</li></ul><Link href="/login" className={styles.guideCta}>免费建立家庭档案 <ArrowRight size={17} /></Link><small>公开查询不受影响，无需信用卡。</small></div>
        <div className={styles.methodCard}><p className="eyebrow">如何阅读</p><h2>别只看一个数字</h2><p>距离、课程、学校文化和孩子的长期投入，应该与历年参考一起看。</p><Link href="/methodology">了解比较口径 <ArrowRight size={15} /></Link></div>
      </aside>
    </div>

    {selectedSchools.length > 0 && <div className={styles.compareBar} role="status"><div><Scales size={20} weight="duotone" /><span><strong>已选 {selectedSchools.length} 所学校</strong><small>最多选择 3 所，公开比较不需要登录</small></span></div><div className={styles.compareBarActions}><button type="button" onClick={() => setCompareSlugs([])}>清空</button><Link href={compareHref(compareSlugs)}>查看比较 <ArrowRight size={16} /></Link></div></div>}
  </section>;
}
