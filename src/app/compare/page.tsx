import type { Metadata } from "next";
import Link from "next/link";
import { Scales, Sparkle } from "@phosphor-icons/react/dist/ssr";
import { JsonLd } from "@/components/json-ld";
import { SavedComparisonList } from "@/components/saved-comparison-list";
import { SchoolComparison } from "@/components/school-comparison";
import { getSchool, getSchoolList } from "@/lib/api";
import { SITE_URL } from "@/lib/site";
import styles from "./compare.module.css";

export const metadata: Metadata = {
  title: "学校比较｜同一口径看新加坡学校",
  description: "无需登录即可比较 2–3 所新加坡学校的阶段、位置、课程、历年录取参考、P1 与 CCA 公开资料。",
  alternates: { canonical: "/compare" },
};

function valuesFromQuery(value?: string | string[]) {
  const values = Array.isArray(value) ? value : value ? [value] : [];
  return [...new Set(values.flatMap((item) => item.split(",")).map((item) => item.trim()).filter(Boolean))].slice(0, 3);
}

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ school?: string | string[]; q?: string }> }) {
  const params = await searchParams;
  const selectedSlugs = valuesFromQuery(params.school);
  const query = params.q?.trim() ?? "";
  const [schoolList, selectedSchools] = await Promise.all([
    getSchoolList({ limit: 100, q: query }),
    Promise.all(selectedSlugs.map((slug) => getSchool(slug))),
  ]);
  const schools = selectedSchools.filter((school): school is NonNullable<typeof school> => Boolean(school));
  const optionSchools = [...schoolList.data, ...schools.map((school) => school.data)].filter((school, index, all) => all.findIndex((candidate) => candidate.slug === school.slug) === index);
  const itemList = { "@context": "https://schema.org", "@type": "ItemList", name: "新加坡学校比较", numberOfItems: schools.length, itemListElement: schools.map((school, index) => ({ "@type": "ListItem", position: index + 1, url: `${SITE_URL}/schools/${school.data.slug}`, name: school.data.name })) };

  return <div className="container content-page">
    <JsonLd data={itemList} />
    <nav className="breadcrumb"><Link href="/">首页</Link><span>›</span><Link href="/schools">找学校</Link><span>›</span><span>学校比较</span></nav>
    <header className={styles.hero}>
      <div><p className="eyebrow">PUBLIC SCHOOL COMPARISON</p><h1>把 2–3 所学校放在同一张桌上</h1><p>先用同一组字段看清差异，再决定哪些学校值得加入家庭规划。公开比较不需要登录，保存和个性化解释再建立档案。</p><div className={styles.heroActions}><Link href="/schools">继续找学校 <span>→</span></Link><span><Sparkle size={16} />公开比较 · 无需登录</span></div></div>
      <div className={styles.heroNote}><Scales size={30} weight="duotone" /><strong>比较四类差异</strong><small>学校条件 · 课程路径 · 历年参考 · 课外活动</small></div>
    </header>

    <section className={styles.selectorCard} aria-labelledby="compare-selector-title">
      <div className={styles.selectorIntro}><p className="eyebrow">01 · SELECT</p><h2 id="compare-selector-title">选择学校</h2><p>最多选择三所；选择完成后，浏览器地址可以直接分享给家人。</p><div className={styles.selectionProgress}><span className={schools.length >= 1 ? styles.progressDotActive : styles.progressDot} /><span className={schools.length >= 2 ? styles.progressDotActive : styles.progressDot} /><span className={schools.length >= 3 ? styles.progressDotActive : styles.progressDot} /><small>{schools.length} / 3 已选择</small></div></div>
      <form className={styles.selectorForm} action="/compare" method="get">
        <label className={styles.searchLabel}>先搜索学校<input name="q" defaultValue={query} placeholder="输入英文名称或关键字" /></label>
        {[0, 1, 2].map((index) => <label key={index}>学校 {index + 1}<select name="school" defaultValue={selectedSlugs[index] ?? ""}><option value="">{index < 2 ? "请选择学校" : "可选"}</option>{optionSchools.map((school) => <option value={school.slug} key={school.slug}>{school.name}</option>)}</select></label>)}
        <button type="submit">更新比较 <Scales size={16} /></button>
      </form>
    </section>

    <SchoolComparison schools={schools} />
    <SavedComparisonList />
  </div>;
}
