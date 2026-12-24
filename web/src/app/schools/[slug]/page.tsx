import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Buildings, CalendarBlank, ChartLineUp, Check, GraduationCap, Heart, MapPin, Scales, Sparkle } from "@phosphor-icons/react/dist/ssr";
import { notFound } from "next/navigation";
import { FollowSchoolButton } from "@/components/follow-school-button";
import { JsonLd } from "@/components/json-ld";
import { TrackEvent } from "@/components/track-event";
import { OneMapPanel } from "@/components/one-map-loader";
import { PublicSchoolProfile } from "@/components/public-school-profile";
import { SchoolDataExplorer } from "@/components/school-data-explorer";
import { getSchool } from "@/lib/api";
import { cutoffSummaryLines, cutoffSummaryNote, cutoffSummaryScale } from "@/lib/cutoff-summary";
import { schoolLabel } from "@/lib/school-labels";
import { getRequestLocale } from "@/lib/request-locale";
import { buildP1OverviewAssessment } from "@/lib/p1-overview-assessment";
import { buildSecondaryCutoffAssessment } from "@/lib/secondary-cutoff-assessment";
import { p1RegistrationContent } from "@/lib/p1-registration-content.zh-SG";
import { schoolCutoffContent } from "@/lib/school-cutoff-content.zh-SG";
import { schoolContent } from "@/lib/school-content.zh-SG";
import { getSiteName, SITE_URL } from "@/lib/site";
import styles from "./school.module.css";
import { canonicalUrl, defaultShareImages, localeAlternates } from "@/lib/seo";
import { getSiteMetadataContent } from "@/lib/site-metadata-content";

type Props = { params: Promise<{ slug: string }> };
type Fact = [string, string | number | boolean | undefined];
type OfficialLink = { label: string; url: string };
type OfficialLinkGroup = { label: string; links: OfficialLink[] };

const levelNames: Record<string, string> = { primary: "小学", secondary: "中学", jc: "JC", polytechnic: "Poly", university: "大学", mixed: "混合学段" };
const yesNo = (value: boolean | undefined) => value === undefined ? undefined : value ? "是" : "否";
const value = (item: unknown) => typeof item === "object" ? JSON.stringify(item) : String(item);
const factLabel = (label: string) => ({ bus_desc: "巴士路线", fax_no: "传真", first_vp_name: "第一副校长", second_vp_name: "第二副校长", third_vp_name: "第三副校长", principal_name: "校长", mrt_desc: "邻近地铁", mothertongue1_code: "母语 1", mothertongue2_code: "母语 2", mothertongue3_code: "母语 3" }[label] || label);

const officialLinks = (extra: Record<string, unknown> | undefined): OfficialLink[] => {
  const item = extra?.officialProgrammeLinks;
  if (!Array.isArray(item)) return [];
  return item.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const record = entry as Record<string, unknown>;
    return typeof record.label === "string" && typeof record.url === "string" ? [{ label: record.label, url: record.url }] : [];
  });
};

const linksFromExtra = (extra: Record<string, unknown> | undefined, key: string): OfficialLink[] => {
  const item = extra?.[key];
  if (!Array.isArray(item)) return [];
  return item.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const record = entry as Record<string, unknown>;
    return typeof record.label === "string" && typeof record.url === "string" ? [{ label: record.label, url: record.url }] : [];
  });
};

const externalUrl = (url: string) => /^https?:\/\//i.test(url) ? url : `https://${url}`;

const internalExtraKeys = new Set([
  "officialProgrammeLinks", "officialAdmissionLinks", "officialContactLinks", "officialAboutLinks", "officialWebsiteTitle", "officialWebsiteDescription", "officialWebsiteFinalUrl", "officialWebsiteStatus", "officialWebsiteCheckedAt", "officialWebsiteDocumentId", "officialWebsiteError", "officialTelephone", "officialEmail", "officialAddress", "coordinateSource", "coordinateQuery", "coordinateSourceDocumentId", "profileAliasOf", "profileAliasName", "profileAliasMatch",
]);

function latestYear(values: number[]) {
  return values.length ? Math.max(...values) : undefined;
}

function countLabel(count: number, singular: string, plural = `${singular}`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function formatCutoffRange(range?: { low: number; high: number }, roundOutward = false) {
  if (!range) return undefined;
  const lowValue = roundOutward ? Math.floor(range.low) : range.low;
  const highValue = roundOutward ? Math.ceil(range.high) : range.high;
  const low = Number.isInteger(lowValue) ? String(lowValue) : lowValue.toFixed(1);
  const high = Number.isInteger(highValue) ? String(highValue) : highValue.toFixed(1);
  return low === high ? `AL ${low}` : `AL ${low}–${high}`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await getRequestLocale();
  const { slug } = await params;
  const detail = await getSchool(slug);
  if (!detail) return { title: locale === "en-SG" ? "School not found" : "学校未找到", robots: { index: false, follow: false } };
  const school = detail.data;
  const shareDescription = locale === "en-SG" ? `Public school profile and historical data for ${school.name}.` : `${school.name} 的公开学校资料与历年数据。`;
  return {
    title: locale === "en-SG" ? `${school.name} | school profile and historical data` : `${school.name}｜学校资料与历年数据`,
    description: locale === "en-SG" ? `Public profile for ${school.name}: location, programmes, current CCAs, historical admission references, PSLE insights, and event records.` : `${school.name} 的公开学校资料：位置、课程、当前 CCA、历年 P1 与录取参考、PSLE 学业表现和赛事记录。`,
    alternates: localeAlternates(locale, `/schools/${school.slug}`),
    openGraph: { type: "website", title: `${school.name}｜${getSiteName(locale)}`, description: shareDescription, url: `/${locale}/schools/${school.slug}`, images: defaultShareImages(getSiteMetadataContent(locale).imageAlt) },
    twitter: { card: "summary_large_image", title: `${school.name}｜${getSiteName(locale)}`, description: shareDescription, images: ["/assets/og-default.jpg"] },
  };
}

export default async function SchoolPage({ params }: Props) {
  const locale = await getRequestLocale();
  const { slug } = await params;
  const detail = await getSchool(slug);
  if (!detail) notFound();
  const {
    data: school,
    cutoffs = [],
    p1Registration = [],
    ccaOutcomes = [],
    ccaRankings = [],
    subjects = [],
    currentCCAs = [],
    programmes = [],
    nsgEvents = [],
    performanceInsights = [],
    institutionStatistics = [],
  } = detail;
  const schoolURL = canonicalUrl(locale, `/schools/${school.slug}`);
  const jsonLd = [
    { "@context": "https://schema.org", "@type": "EducationalOrganization", "@id": `${SITE_URL}/schools/${school.slug}#school`, name: school.name, url: schoolURL, mainEntityOfPage: schoolURL, address: school.address ? { "@type": "PostalAddress", streetAddress: school.address, postalCode: school.postalCode, addressCountry: "SG" } : undefined, geo: school.latitude !== undefined && school.longitude !== undefined ? { "@type": "GeoCoordinates", latitude: school.latitude, longitude: school.longitude } : undefined, telephone: school.phone || undefined, sameAs: school.website ? [school.website] : undefined },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: locale === "en-SG" ? "Home" : "首页", item: canonicalUrl(locale, "/") }, { "@type": "ListItem", position: 2, name: locale === "en-SG" ? "Schools" : "找学校", item: canonicalUrl(locale, "/schools") }, { "@type": "ListItem", position: 3, name: school.name }] },
  ];
  if (locale === "en-SG") return <><JsonLd data={jsonLd} /><PublicSchoolProfile detail={detail} /></>;
  const stage = levelNames[school.level] ?? school.level;
  const highlights = [
    school.integratedProgramme && "IP 直通车",
    school.sap && "SAP 特选",
    school.autonomous && "自主学校",
    school.gifted && "GEP 天才班",
    ...Array.from(new Set(programmes.map((row) => row.category.toUpperCase()).filter((category) => category === "ALP" || category === "LLP"))),
  ].filter((item): item is string => Boolean(item));
  const p1Assessment = school.level === "primary" ? buildP1OverviewAssessment(p1Registration) : undefined;
  const p1Summary = p1Assessment ? p1RegistrationContent.overview.assessment[p1Assessment.level] : undefined;
  const secondaryCutoffAssessment = school.level === "secondary" ? buildSecondaryCutoffAssessment(cutoffs) : undefined;
  const cutoffSummary = secondaryCutoffAssessment?.forecast
    ? formatCutoffRange(secondaryCutoffAssessment.forecast, true)
    : formatCutoffRange(secondaryCutoffAssessment?.observed);
  const facts: Fact[] = [
    ["教育阶段", stage], ["MOE School Code", school.moeSchoolCode], ["地区", school.planningArea], ["分区", school.zone],
    ["学校类型", schoolLabel(locale, "ownership", school.ownershipType)], ["招生性别", schoolLabel(locale, "gender", school.gender)], ["上课时段", schoolLabel(locale, "session", school.session)], ["地址", school.address],
    ["邮编", school.postalCode], ["电话", school.phone], ["电邮", school.email], ["官网", school.website],
    ["SAP", yesNo(school.sap)], ["Autonomous", yesNo(school.autonomous)], ["Gifted Education", yesNo(school.gifted)],
    ["Integrated Programme", yesNo(school.integratedProgramme)],
  ].filter(([, item]) => item !== undefined && item !== "") as Fact[];
  const mapMarkers = school.latitude !== undefined && school.longitude !== undefined && school.latitude >= 1.1 && school.latitude <= 1.5 && school.longitude >= 103.5 && school.longitude <= 104.2
    ? [{ id: String(school.id), latitude: school.latitude, longitude: school.longitude, title: school.name, level: school.level, subtitle: [school.address, school.postalCode].filter(Boolean).join(" · ") }]
    : [];
  const programmeLinks = officialLinks(school.extra);
  const officialLinkGroups: OfficialLinkGroup[] = [
    { label: schoolContent.officialProgrammeHeading, links: programmeLinks },
    { label: schoolContent.officialAdmissionHeading, links: linksFromExtra(school.extra, "officialAdmissionLinks") },
    { label: schoolContent.officialContactHeading, links: linksFromExtra(school.extra, "officialContactLinks") },
    { label: schoolContent.officialAboutHeading, links: linksFromExtra(school.extra, "officialAboutLinks") },
  ].filter((group) => group.links.length > 0);
  const officialWebsiteStatus = school.extra?.officialWebsiteStatus;
  const officialWebsiteStatusLabel = typeof officialWebsiteStatus === "string" && officialWebsiteStatus in schoolContent.officialWebsiteStatus
    ? schoolContent.officialWebsiteStatus[officialWebsiteStatus as keyof typeof schoolContent.officialWebsiteStatus]
    : undefined;
  const officialWebsiteTitle = typeof school.extra?.officialWebsiteTitle === "string" ? school.extra.officialWebsiteTitle : undefined;
  const officialWebsiteDescription = typeof school.extra?.officialWebsiteDescription === "string" ? school.extra.officialWebsiteDescription : undefined;
  const hasOfficialWebsiteSection = school.level === "private" && Boolean(officialWebsiteStatusLabel || officialWebsiteTitle || officialWebsiteDescription || officialLinkGroups.length > 0);
  const extraFacts = school.extra ? Object.entries(school.extra).filter(([label]) => !internalExtraKeys.has(label)) : [];
  const compareHref = `/compare?school=${encodeURIComponent(school.slug)}`;
  const loginHref = `/login?next=${encodeURIComponent(`/schools/${school.slug}`)}`;
  const planHref = `/login?next=${encodeURIComponent(`/plan?school=${school.slug}`)}`;

  return <div className="container content-page">
    <JsonLd data={jsonLd} />
    <TrackEvent event="school_view" params={{ school: school.slug, level: school.level }} />
    <nav className="breadcrumb"><Link href="/">首页</Link><span>›</span><Link href="/schools">找学校</Link><span>›</span><span>{school.name}</span></nav>

    <header className={styles.profileHero}>
      <div className={styles.identityBlock}>
        <div className={styles.identityMark} aria-hidden="true"><Buildings size={31} weight="duotone" /></div>
        <div>
          <p className="eyebrow">PUBLIC SCHOOL PROFILE</p>
          <h1>{school.name}</h1>
          <p className={styles.identitySubline}>{[stage, schoolLabel(locale, "ownership", school.ownershipType), schoolLabel(locale, "gender", school.gender)].filter(Boolean).join(" · ")}</p>
          <div className={styles.chipList}>
            {school.planningArea && <span><MapPin size={15} weight="duotone" />{school.planningArea}</span>}
            {school.sap && <span>SAP</span>}
            {school.autonomous && <span>Autonomous</span>}
            {school.integratedProgramme && <span>Integrated Programme</span>}
            {school.gifted && <span>Gifted Education</span>}
          </div>
        </div>
      </div>
      <div className={styles.heroActions}>
        <Link href={compareHref} className={styles.primaryAction}><Scales size={18} weight="duotone" />加入比较</Link>
        <FollowSchoolButton slug={school.slug} level={school.level} className={styles.secondaryAction} />
        <Link href={planHref} className={styles.planAction}><Sparkle size={18} weight="duotone" />加入规划</Link>
      </div>
      <div className={styles.publicSignal}><Check size={20} weight="bold" /><div><strong>先公开了解，再决定是否建立档案</strong><span>本页不需要登录；登录后可保存学校、结合孩子情况做个性化分析。</span></div></div>
    </header>

    <nav className={styles.sectionTabs} aria-label="学校资料分区"><a href="#overview">概览</a><a href="#admission">入学趋势</a><a href="#learning">课程与 CCA</a><a href="#achievements">活动与赛事</a><a href="#profile">完整资料</a></nav>

    <section id="overview" className={styles.overviewGrid}>
      <article className={styles.overviewCard}>
        <div className={styles.sectionTitle}><div><p className="eyebrow">START HERE</p><h2>做决定前先看这四项</h2></div><GraduationCap size={25} weight="duotone" /></div>
        <p className={styles.lead}>录取分数、位置、学校性质和特色项目，是家长比较学校时最常用的四个维度。</p>
        <div className={styles.signalGrid}>
          <div><span>{school.level === "primary" ? "P1 入学评估" : "录取分数"}</span><strong className={school.cutoffSummary ? styles.cutoffLines : undefined} title={school.cutoffSummary ? cutoffSummaryNote(locale) : undefined}>{school.cutoffSummary ? cutoffSummaryLines(school.cutoffSummary).map((line) => <span key={line}>{line}</span>) : cutoffSummary || (p1Summary ? <Link href="/guides/p1-registration">{p1Summary}</Link> : p1Registration.length ? "近3年数据不足" : "暂未整理")}</strong><small>{school.cutoffSummary ? `${cutoffSummaryScale(school.cutoffSummary)} · 一般入学最低–最高分` : secondaryCutoffAssessment?.forecast ? schoolCutoffContent.forecastHint(secondaryCutoffAssessment.nextYear, secondaryCutoffAssessment.comparableYears[0], secondaryCutoffAssessment.comparableYears.at(-1)) : p1Assessment ? `${p1Assessment.comparableYears} 个可比年份 · P1 专题` : p1Registration.length ? "近3年评估资料不足" : "录取参考区间"}</small></div>
          <div><span>位置</span><strong>{school.planningArea || "待确认"}</strong><small>{school.address || (school.postalCode ? `邮编 ${school.postalCode}` : "地址待补充")}</small></div>
          <div><span>学校性质</span><strong>{schoolLabel(locale, "ownership", school.ownershipType) || stage}</strong><small>{[schoolLabel(locale, "gender", school.gender), schoolLabel(locale, "session", school.session)].filter(Boolean).join(" · ") || stage}</small></div>
          <div><span>特色项目</span><strong>{highlights.length ? highlights.join(" · ") : "常规课程"}</strong><small>{currentCCAs.length ? `${currentCCAs.length} 个 CCA` : "CCA 资料待补充"}</small></div>
        </div>
      </article>
      <aside className={styles.guideCard}>
        <div className={styles.sectionTitle}><div><p className="eyebrow">HOW TO READ</p><h2>按你的问题开始</h2></div><ChartLineUp size={25} weight="duotone" /></div>
        <ul><li><Check size={16} weight="bold" /><span><strong>准备入学</strong>先看 P1 或历年录取参考。</span></li><li><Check size={16} weight="bold" /><span><strong>关注课程</strong>查看特色课程、科目与当前 CCA。</span></li><li><Check size={16} weight="bold" /><span><strong>重视成长</strong>查看 PSLE、CCA 赛果与赛事记录。</span></li><li><Check size={16} weight="bold" /><span><strong>准备做决定</strong>加入比较，或登录保存到规划。</span></li></ul>
        <Link href={loginHref} className={styles.guideCta}>获取个性化评估 <ArrowRight size={16} /></Link>
      </aside>
    </section>

    <div className={styles.layout}>
      <article>
        <section id="data" className={styles.dataSection}><div className={styles.sectionHeading}><div><p className="eyebrow">HISTORICAL DATA</p><h2>历年数据与筛选</h2><p>按年份、报名阶段、类别和项目查看已入库记录；不同学段和分数量尺不要直接横向比较。</p></div><CalendarBlank size={24} weight="duotone" /></div><SchoolDataExplorer schoolName={school.name} cutoffs={cutoffs} p1Registration={p1Registration} ccaOutcomes={ccaOutcomes} ccaRankings={ccaRankings} currentCCAs={currentCCAs} programmes={programmes} nsgEvents={nsgEvents} performanceInsights={performanceInsights} institutionStatistics={institutionStatistics} /></section>

        <section className={styles.mapSection} aria-label="学校位置"><div className={styles.sectionHeading}><div><p className="eyebrow">LOCATION</p><h2>位置与通勤</h2><p>先确认学校位置，再把通勤时间放进家庭规划。</p></div><MapPin size={24} weight="duotone" /></div>{mapMarkers.length > 0 ? <details className={styles.mapDisclosure}><summary>打开地图与通勤工具 <span>查看路线、附近地铁与巴士</span></summary><OneMapPanel markers={mapMarkers} detail /></details> : <p className={styles.mapEmpty}>暂时没有可用坐标；可先参考地址、邮编和附近地区。</p>}</section>

        {hasOfficialWebsiteSection && <section className={styles.profileSection}><div className={styles.sectionHeading}><div><p className="eyebrow">SCHOOL LINKS</p><h2>{schoolContent.officialWebsiteHeading}</h2><p>{schoolContent.officialWebsiteIntro}</p></div></div>{officialWebsiteStatusLabel && <p className={styles.officialStatus}>{officialWebsiteStatusLabel}</p>}{officialWebsiteTitle && <h3>{officialWebsiteTitle}</h3>}{officialWebsiteDescription && <p className={styles.bodyCopy}>{officialWebsiteDescription}</p>}{officialLinkGroups.map((group) => <div key={group.label}><h3>{group.label}</h3><div className={styles.officialLinks}>{group.links.map((link) => <a className={styles.officialLink} href={externalUrl(link.url)} target="_blank" rel="noreferrer" key={link.url}><strong>{link.label}</strong><span>{schoolContent.officialProgrammeSource} ↗</span></a>)}</div></div>)}</section>}

        {subjects.length > 0 && <details className={styles.foldSection}><summary>开设科目 <span>{subjects.length} 项 · 展开查看</span></summary><section className={styles.profileSection}><div className={styles.sectionHeading}><div><p className="eyebrow">SUBJECTS</p><h2>开设科目</h2><p>完整列出当前资料中的科目，适合在比较学校时作为课程广度的入口。</p></div><span className={styles.sectionCount}>{countLabel(subjects.length, "项")}</span></div><div className={styles.tagList}>{subjects.map((subject) => <span key={subject}>{subject}</span>)}</div></section></details>}

        <details id="profile" className={styles.foldSection}><summary>完整资料 <span>地址、联系方式、学校属性 · 展开查看</span></summary><section className={styles.profileSection}><div className={styles.sectionHeading}><div><p className="eyebrow">SCHOOL PROFILE</p><h2>学校概览</h2><p>这里保留已入库的学校字段，方便家长查找地址、联系方式、学校属性和课程标签。</p></div><span className={styles.sectionCount}>{countLabel(facts.length + extraFacts.length, "项资料")}</span></div><dl className={styles.facts}>{facts.map(([label, item]) => <div key={label}><dt>{label}</dt><dd>{label === "官网" && typeof item === "string" ? <a href={externalUrl(item)} target="_blank" rel="noreferrer">{item} ↗</a> : item}</dd></div>)}</dl>{extraFacts.length > 0 && <><h3>其他学校资料</h3><dl className={styles.facts}>{extraFacts.map(([label, item]) => <div key={label}><dt>{factLabel(label)}</dt><dd>{value(item)}</dd></div>)}</dl></>}</section></details>
      </article>
      <aside className={styles.sidebar}><nav className={styles.quickNav} aria-label="学校资料导航"><p className="eyebrow">ON THIS PAGE</p><a href="#overview">公开轮廓 <ArrowRight size={14} /></a>{p1Registration.length > 0 && <a href="#admission">P1 / 入学资料 <ArrowRight size={14} /></a>}{cutoffs.length > 0 && <a href="#cutoffs">历年录取参考 <ArrowRight size={14} /></a>}{performanceInsights.length > 0 && <a href="#performance">PSLE 学业表现 <ArrowRight size={14} /></a>}{(programmes.length > 0 || currentCCAs.length > 0) && <a href="#learning">课程与当前 CCA <ArrowRight size={14} /></a>}{(ccaOutcomes.length > 0 || ccaRankings.length > 0) && <a href="#achievements">CCA 赛果与排名 <ArrowRight size={14} /></a>}{nsgEvents.length > 0 && <a href="#events">学校赛事记录 <ArrowRight size={14} /></a>}<a href="#profile">完整学校资料 <ArrowRight size={14} /></a></nav><div className={styles.sidebarCta}><Heart size={22} weight="duotone" /><p className="eyebrow">NEXT STEP</p><h2>把公开信息变成家庭决定</h2><p>登录后保存学校、建立学生档案，系统会结合目标、成绩和通勤条件给出更具体的路径建议。</p><Link href={loginHref}>免费建立档案 <ArrowRight size={15} /></Link></div><div className={styles.readingNote}><p className="eyebrow">READ WITH CARE</p><p>历史参考用于理解竞争区间，不代表录取概率；完整口径请查看方法说明。</p><Link href="/methodology">阅读方法说明 →</Link></div></aside>
    </div>
  </div>;
}
