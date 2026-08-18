import type { Metadata } from "next";
import Image from "next/image";
import { VerifySession } from "@/components/verify-session";
import { loginContent } from "@/lib/login-content.zh-SG";
import styles from "../../login/login.module.css";

export const metadata: Metadata = {
  title: loginContent.verifyPageTitle,
  robots: { index: false, follow: false },
};

type Props = { searchParams: Promise<{ token?: string; next?: string }> };

export default async function VerifyPage({ searchParams }: Props) {
  const { token = "", next = "" } = await searchParams;
  return <div className={styles.page}>
    <header className={styles.header}><div className={styles.headerInner}><div className={styles.brand}><Image src="/assets/brand-mark.png" width={46} height={46} alt="" priority /><strong>{loginContent.brand}</strong></div></div></header>
    <div className={styles.layout}><section className={styles.story}><div className={styles.storyCopy}><p className={styles.eyebrow}>{loginContent.verifyEyebrow}</p><h1>{loginContent.verifyTitle}</h1><p>{loginContent.verifyDescription}</p></div></section><VerifySession token={token} nextPath={next} /></div>
  </div>;
}
