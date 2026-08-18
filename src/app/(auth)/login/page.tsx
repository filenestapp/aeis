import type { Metadata } from "next";
import Image from "next/image";
import { Bank, LockKey, Path, Student } from "@phosphor-icons/react/dist/ssr";
import { LoginForm } from "@/components/login-form";
import { loginContent as content } from "@/lib/login-content.zh-SG";
import styles from "./login.module.css";

export const metadata: Metadata = {
  title: content.pageTitle,
  description: content.pageDescription,
  robots: { index: false, follow: false },
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next = "" } = await searchParams;
  return <div className={styles.page}>
    <header className={styles.header}><div className={styles.headerInner}>
      <div className={styles.brand}><Image src="/assets/brand-mark.png" width={46} height={46} alt="" priority /><strong>{content.brand}</strong></div>
      <span>{content.language}</span>
    </div></header>
    <div className={styles.layout}>
      <section className={styles.story}>
        <div className={styles.storyCopy}><p className={styles.eyebrow}>{content.eyebrow}</p><h1>{content.title}</h1><p>{content.description}</p></div>
        <Image className={styles.familyImage} src="/assets/pathway-family.png" width={480} height={320} alt={content.parentStudentAlt} priority />
        <div className={styles.valueGrid}>
          <article><Bank size={26} weight="duotone" /><div><strong>{content.trustItems[0]}</strong><span>{content.trustDetails[0]}</span></div></article>
          <article><LockKey size={26} weight="duotone" /><div><strong>{content.trustItems[1]}</strong><span>{content.trustDetails[1]}</span></div></article>
          <article><Path size={26} weight="duotone" /><div><strong>{content.trustItems[2]}</strong><span>{content.trustDetails[2]}</span></div></article>
          <article><Student size={26} weight="duotone" /><div><strong>{content.studentSpaceTitle}</strong><span>{content.studentSpaceBody}</span></div></article>
        </div>
      </section>
      <section className={styles.panel}><LoginForm nextPath={next} /></section>
    </div>
  </div>;
}
