import Link from "next/link";
import type { School } from "@/lib/api";
import { formatCutoffSummary } from "@/lib/cutoff-summary";
import { schoolLabel } from "@/lib/school-labels";
import styles from "./school-card.module.css";

const levelNames: Record<string,string> = {primary:"小学",secondary:"中学",jc:"JC",polytechnic:"Poly",university:"大学",mixed:"混合学段"};

export function SchoolCard({ school }: { school: School }) {
  return <article className={styles.card}>
    <div className={styles.top}><span>{levelNames[school.level]||school.level}</span>{school.cutoffSummary&&<strong>{formatCutoffSummary(school.cutoffSummary)}</strong>}</div>
    <h2><Link href={`/schools/${school.slug}`}>{school.name}</Link></h2>
    <dl><div><dt>地区</dt><dd>{school.planningArea||"待补充"}</dd></div><div><dt>类型</dt><dd>{schoolLabel("zh-SG","ownership",school.ownershipType)||"待补充"}</dd></div><div><dt>邮编</dt><dd>{school.postalCode||"待补充"}</dd></div></dl>
    <Link className={styles.more} href={`/schools/${school.slug}`}>查看学校资料与历年数据 →</Link>
  </article>;
}
