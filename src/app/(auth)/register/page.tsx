import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Bank, GlobeHemisphereWest, LockKey, Path, Student } from "@phosphor-icons/react/dist/ssr";
import { RegisterForm } from "@/components/register-form";
import { resolveCurrentContext } from "@/lib/auth-session";
import { getLoginContent } from "@/lib/login-content";
import { getRegisterContent } from "@/lib/register-content";
import { localizedPath } from "@/lib/locale";
import { getRequestLocale } from "@/lib/request-locale";
import styles from "../login/login.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const content = getRegisterContent(await getRequestLocale());
  return { title: content.pageTitle, description: content.pageDescription, robots: { index: false, follow: false } };
}

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const locale = await getRequestLocale();
  const loginContent = getLoginContent(locale);
  const content = getRegisterContent(locale);
  const { next = "", error = "" } = await searchParams;
  const context = await resolveCurrentContext();
  if (context.state === "authenticated") {
    const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : localizedPath(locale, "/plan");
    redirect(safeNext);
  }
  return <div className={styles.page}>
    <header className={styles.header}><div className={styles.headerInner}>
      <Link className={styles.brand} href={localizedPath(locale, "/")}><Image src="/assets/brand-mark.png" width={46} height={46} alt="" priority /><strong>{loginContent.brand}</strong></Link>
      <Link className={styles.languageSwitch} href={localizedPath(locale === "en-SG" ? "zh-SG" : "en-SG", "/register")} aria-label={locale === "en-SG" ? loginContent.switchToChinese : loginContent.switchToEnglish} title={locale === "en-SG" ? loginContent.switchToChinese : loginContent.switchToEnglish}><GlobeHemisphereWest size={21} weight="duotone" /></Link>
    </div></header>
    <div className={styles.layout}>
      <section className={styles.story}>
        <div className={styles.storyCopy}><p className={styles.eyebrow}>{content.eyebrow}</p><h1>{content.title}</h1><p>{content.description}</p></div>
        <Image className={styles.familyImage} src="/assets/pathway-family.png" width={480} height={320} alt={loginContent.parentStudentAlt} priority />
        <div className={styles.valueGrid}>
          <article><Bank size={26} weight="duotone" /><div><strong>{loginContent.trustItems[0]}</strong><span>{loginContent.trustDetails[0]}</span></div></article>
          <article><LockKey size={26} weight="duotone" /><div><strong>{loginContent.trustItems[1]}</strong><span>{loginContent.trustDetails[1]}</span></div></article>
          <article><Path size={26} weight="duotone" /><div><strong>{loginContent.trustItems[2]}</strong><span>{loginContent.trustDetails[2]}</span></div></article>
          <article><Student size={26} weight="duotone" /><div><strong>{loginContent.studentSpaceTitle}</strong><span>{loginContent.studentSpaceBody}</span></div></article>
        </div>
      </section>
      <section className={styles.panel}><RegisterForm nextPath={next || localizedPath(locale, "/plan")} initialError={error} /></section>
    </div>
  </div>;
}
