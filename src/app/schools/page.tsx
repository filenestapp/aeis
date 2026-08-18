import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/json-ld";
import { OneMapPanel } from "@/components/one-map-loader";
import { PublicSchoolDirectory } from "@/components/public-school-directory";
import { getSchoolList } from "@/lib/api";
import { SITE_URL } from "@/lib/site";
import styles from "./schools.module.css";

export const metadata: Metadata = {
  title: "找学校｜新加坡学校公开目录",
  description: "公开查询新加坡小学、中学、JC、Poly 与大学，比较地区、课程、历年录取参考和升学路径；无需登录即可开始。",
  alternates: { canonical: "/schools" },
};

export default async function SchoolsPage({ searchParams }: { searchParams: Promise<{ q?: string; level?: string; page?: string }> }) {
  const params = await searchParams;
  const level = params.level || "";
  const query = params.q || "";
  const page = Math.max(1, Number(params.page) || 1);
  const limit = 24;
  const result = await getSchoolList({ level, q: query, limit, offset: (page - 1) * limit });
  const schools = result.data;
  const total = result.meta.total;
  const mapMarkers = schools.flatMap((school) => school.latitude !== undefined && school.longitude !== undefined && school.latitude >= 1.1 && school.latitude <= 1.5 && school.longitude >= 103.5 && school.longitude <= 104.2 ? [{ id: String(school.id), latitude: school.latitude, longitude: school.longitude, title: school.name, subtitle: [school.planningArea, school.address].filter(Boolean).join(" · "), href: `/schools/${school.slug}` }] : []);
  const itemList = { "@context": "https://schema.org", "@type": "ItemList", name: "新加坡学校公开目录", numberOfItems: schools.length, itemListElement: schools.map((school, index) => ({ "@type": "ListItem", position: index + 1, url: `${SITE_URL}/schools/${school.slug}`, name: school.name })) };

  return <div className="container content-page">
    <JsonLd data={itemList} />
    <nav className="breadcrumb"><Link href="/">首页</Link><span>›</span><span>找学校</span></nav>
    <header className={styles.hero}>
      <div><p className="eyebrow">SINGAPORE SCHOOL FINDER</p><h1>找到适合孩子下一站的学校</h1><p>从阶段、距离和学校特色开始，公开查看学校资料，再决定要不要建立家庭升学规划。</p></div>
      <Link href="/compare" className={styles.heroLink}>先比较 2–3 所学校 <span>→</span></Link>
    </header>
    <PublicSchoolDirectory schools={schools} total={total} query={query} level={level} page={page} limit={limit} />
    {mapMarkers.length > 0 && <details className={styles.mapDisclosure}><summary>按地图查看当前结果 <span>{mapMarkers.length} 所有坐标</span></summary><OneMapPanel markers={mapMarkers} /></details>}
  </div>;
}
