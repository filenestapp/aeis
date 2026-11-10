import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpen, CheckCircle } from "@phosphor-icons/react/dist/ssr";
import { AppShell } from "@/components/app-shell";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { JsonLd } from "@/components/json-ld";
import { LearningCenter } from "@/components/learning-center";
import { PublicLearningCenter } from "@/components/public-learning-center";
import { resolveCurrentContext } from "@/lib/auth-session";
import { resolveLearningHome } from "@/lib/learning-data";
import { getLearningContent, type LearningContent } from "@/lib/learning-content";
import { getPublicLearningContent } from "@/lib/public-learning-content";
import { localizedPath } from "@/lib/locale";
import { getRequestLocale } from "@/lib/request-locale";
import { resolveStudentList } from "@/lib/student-data";
import { getSiteName, SITE_URL } from "@/lib/site";
import styles from "./learn.module.css";
import { localeAlternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const content = getLearningContent(locale);
  const learning = getPublicLearningContent(locale);
  const siteName = getSiteName(locale);
  return {
    title: content.pageTitle,
    description: learning.description,
    alternates: localeAlternates(locale, "/learn"),
    openGraph: { type: "website", url: localizedPath(locale, "/learn"), title: `${learning.breadcrumbCurrent}｜${siteName}`, description: learning.title },
  };
}

function PublicPage({ locale }: { locale: "zh-SG" | "en-SG" }) {
  const learning = getPublicLearningContent(locale);
  const siteName = getSiteName(locale);
  const structuredData = [
    { "@context": "https://schema.org", "@type": "WebPage", name: learning.breadcrumbCurrent, description: learning.description, url: `${SITE_URL}/${locale}/learn`, inLanguage: locale, isPartOf: { "@type": "WebSite", name: siteName, url: SITE_URL } },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: learning.breadcrumbHome, item: `${SITE_URL}/${locale}` }, { "@type": "ListItem", position: 2, name: learning.breadcrumbCurrent, item: `${SITE_URL}/${locale}/learn` }] },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: learning.faqs.map((item) => ({ "@type": "Question", name: item.question, acceptedAnswer: { "@type": "Answer", text: item.answer } })) },
  ];
  return <><JsonLd data={structuredData} /><Header /><PublicLearningCenter locale={locale} /><Footer /></>;
}

function PrivateGate({ title, body, action, href, content }: Readonly<{ title: string; body: string; action: string; href: string; content: LearningContent }>) {
  return <section className={styles.privateGate}><span><BookOpen size={25} weight="duotone" /></span><p className="eyebrow">{content.pageTitle}</p><h1>{title}</h1><p>{body}</p><Link href={href}>{action} <ArrowRight size={16} /></Link></section>;
}

export default async function LearningHomePage() {
  const locale = await getRequestLocale();
  const content = getLearningContent(locale);
  const contextResolution = await resolveCurrentContext();
  if (contextResolution.state !== "authenticated") return <PublicPage locale={locale} />;

  const students = await resolveStudentList();
  const studentData = students.state === "ready" ? students.data : undefined;
  const shellStudents = studentData?.students.map(({ id, displayName, currentStage, onboardingStatus }) => ({ id, displayName, currentStage, onboardingStatus }));
  const shellProps = { context: contextResolution.context, students: shellStudents, currentStudentId: studentData?.currentStudentId, studentDataUnavailable: students.state === "unavailable" };
  const currentStudent = studentData?.students.find((student) => student.id === studentData.currentStudentId) ?? studentData?.students[0];

  if (!currentStudent || currentStudent.onboardingStatus !== "completed") {
    return <AppShell {...shellProps}><div className={styles.privatePage}><PrivateGate title={content.profileRequiredTitle} body={content.profileRequiredBody} action={content.completeProfile} href={localizedPath(locale, "/onboarding/students/new")} content={content} /></div></AppShell>;
  }

  const home = await resolveLearningHome(currentStudent.id);
  if (home.state !== "ready") {
    return <AppShell {...shellProps}><div className={styles.privatePage}><PrivateGate title={content.unavailableTitle} body={content.unavailableBody} action={content.backToPlan} href={localizedPath(locale, "/plan")} content={content} /></div></AppShell>;
  }

  return <AppShell {...shellProps}><div className={styles.privatePage}><header className={styles.privateHero}><div><p className="eyebrow">{content.currentStudentPrefix}{currentStudent.displayName}</p><h1>{content.pageTitle}</h1><p>{content.pageDescription}</p></div><div className={styles.privateNote}><CheckCircle size={20} /><span>{content.evidence}</span></div></header><LearningCenter studentId={currentStudent.id} initialHome={home.data} /></div></AppShell>;
}
