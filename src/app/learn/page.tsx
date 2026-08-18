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
import { learningContent as content } from "@/lib/learning-content.zh-SG";
import { resolveStudentList } from "@/lib/student-data";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import styles from "./learn.module.css";

export const metadata: Metadata = {
  title: "学习中心｜用诊断和练习突破升学瓶颈",
  description: "公开了解新加坡学生的诊断、针对性练习、AI 批改和学习规划如何连接；登录后建立私有学生学习空间。",
  alternates: { canonical: "/learn" },
  openGraph: { type: "website", url: "/learn", title: `学习中心｜${SITE_NAME}`, description: "让每次练习都回到下一步。" },
};

const structuredData = [
  { "@context": "https://schema.org", "@type": "WebPage", name: "新加坡学习中心", description: metadata.description, url: `${SITE_URL}/learn`, inLanguage: "zh-SG", isPartOf: { "@type": "WebSite", name: SITE_NAME, url: SITE_URL } },
  { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "首页", item: SITE_URL }, { "@type": "ListItem", position: 2, name: "学习中心", item: `${SITE_URL}/learn` }] },
  { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: [
    { "@type": "Question", name: "没有登录可以使用学习中心吗？", acceptedAnswer: { "@type": "Answer", text: "可以先查看学习方法、题库和 AI 批改的工作方式；开始诊断、保存答案和查看个人掌握度需要登录并选择学生档案。" } },
    { "@type": "Question", name: "一次诊断结果会决定升学路径吗？", acceptedAnswer: { "@type": "Answer", text: "不会。诊断只补充一个阶段性的学习证据，系统会结合目标、历史作答和复测结果，再决定是否需要调整瓶颈计划。" } },
    { "@type": "Question", name: "AI 会直接替学生做题吗？", acceptedAnswer: { "@type": "Answer", text: "默认先给分层提示和错因解释，不直接替学生提交答案。低置信度批改会进入复核，不会伪装成确定分数。" } },
  ] },
];

function PublicPage() {
  return <><JsonLd data={structuredData} /><Header /><PublicLearningCenter /><Footer /></>;
}

function PrivateGate({ title, body, action, href }: Readonly<{ title: string; body: string; action: string; href: string }>) {
  return <section className={styles.privateGate}><span><BookOpen size={25} weight="duotone" /></span><p className="eyebrow">{content.pageTitle}</p><h1>{title}</h1><p>{body}</p><Link href={href}>{action} <ArrowRight size={16} /></Link></section>;
}

export default async function LearningHomePage() {
  const contextResolution = await resolveCurrentContext();
  if (contextResolution.state !== "authenticated") return <PublicPage />;

  const students = await resolveStudentList();
  const studentData = students.state === "ready" ? students.data : undefined;
  const shellStudents = studentData?.students.map(({ id, displayName, currentStage, onboardingStatus }) => ({ id, displayName, currentStage, onboardingStatus }));
  const shellProps = { context: contextResolution.context, students: shellStudents, currentStudentId: studentData?.currentStudentId, studentDataUnavailable: students.state === "unavailable" };
  const currentStudent = studentData?.students.find((student) => student.id === studentData.currentStudentId) ?? studentData?.students[0];

  if (!currentStudent || currentStudent.onboardingStatus !== "completed") {
    return <AppShell {...shellProps}><div className={styles.privatePage}><PrivateGate title={content.profileRequiredTitle} body={content.profileRequiredBody} action="完成学生档案" href="/onboarding/students/new" /></div></AppShell>;
  }

  const home = await resolveLearningHome(currentStudent.id);
  if (home.state !== "ready") {
    return <AppShell {...shellProps}><div className={styles.privatePage}><PrivateGate title={content.unavailableTitle} body={content.unavailableBody} action="回到我的规划" href="/plan" /></div></AppShell>;
  }

  return <AppShell {...shellProps}><div className={styles.privatePage}><header className={styles.privateHero}><div><p className="eyebrow">{content.currentStudentPrefix}{currentStudent.displayName}</p><h1>{content.pageTitle}</h1><p>{content.pageDescription}</p></div><div className={styles.privateNote}><CheckCircle size={20} /><span>学习证据会回到当前规划</span></div></header><LearningCenter studentId={currentStudent.id} initialHome={home.data} /></div></AppShell>;
}
