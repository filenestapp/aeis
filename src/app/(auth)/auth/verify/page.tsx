import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { GlobeHemisphereWest } from "@phosphor-icons/react/dist/ssr";
import { VerifySession } from "@/components/verify-session";
import { getLoginContent } from "@/lib/login-content";
import { localizedPath } from "@/lib/locale";
import { getRequestLocale } from "@/lib/request-locale";
import styles from "../../login/login.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const content = getLoginContent(await getRequestLocale());
  return { title: content.verifyPageTitle, robots: { index: false, follow: false } };
}

type Props = { searchParams: Promise<{ token?: string; next?: string }> };

export default async function VerifyPage({ searchParams }: Props) {
  const locale = await getRequestLocale();
  const loginContent = getLoginContent(locale);
  const { token = "", next = "" } = await searchParams;
  return <div className={styles.page}>
    <header className={styles.header}><div className={styles.headerInner}><Link href={localizedPath(locale, "/")} className={styles.brand}><Image src="/assets/brand-mark.png" width={46} height={46} alt="" priority /><strong>{loginContent.brand}</strong></Link><Link className={styles.languageSwitch} href={localizedPath(locale === "en-SG" ? "zh-SG" : "en-SG", "/auth/verify")} aria-label={locale === "en-SG" ? loginContent.switchToChinese : loginContent.switchToEnglish} title={locale === "en-SG" ? loginContent.switchToChinese : loginContent.switchToEnglish}><GlobeHemisphereWest size={21} weight="duotone" /></Link></div></header>
    <div className={styles.layout}><section className={styles.story}><div className={styles.storyCopy}><p className={styles.eyebrow}>{loginContent.verifyEyebrow}</p><h1>{loginContent.verifyTitle}</h1><p>{loginContent.verifyDescription}</p></div></section><VerifySession token={token} nextPath={next} /></div>
  </div>;
}
