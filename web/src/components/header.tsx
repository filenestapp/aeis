"use client";

import Image from "next/image";
import Link from "next/link";
import { GlobeHemisphereWest, List, X } from "@phosphor-icons/react";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import type { CurrentContext } from "@/lib/auth-session";
import { useLocale } from "@/components/locale-provider";
import { localizedPath, withoutLocale } from "@/lib/locale";
import { getSiteContent } from "@/lib/site-content";
import { track } from "@/lib/analytics";

function AccountControl({ context }: { context?: CurrentContext }) {
  const router = useRouter();
  const locale = useLocale();
  const content = getSiteContent(locale);
  const [signingOut, setSigningOut] = useState(false);
  if (!context) return <Link className="header-cta" href={localizedPath(locale, "/login?next=%2Fplan")} onClick={() => track("sign_in_start", { from: "header" })}><span className="header-cta-full">{content.browseSchools}</span><span className="header-cta-short">{content.startPlanning}</span></Link>;
  const initial = context.user.email.slice(0, 1).toUpperCase();
  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.refresh();
      setSigningOut(false);
    }
  }
  return <details className="header-account">
    <summary aria-label={content.accountMenu}><span className="header-account-avatar">{initial}</span><span className="header-account-label">{content.myPlan}</span></summary>
    <div className="header-account-popover"><strong>{context.user.email}</strong><Link href={localizedPath(locale, "/plan")}>{content.openPlan} →</Link><button type="button" onClick={() => void signOut()} disabled={signingOut}>{signingOut ? content.signingOut : content.signOut}</button></div>
  </details>;
}

function LanguageSwitch() {
  const locale = useLocale();
  const pathname = usePathname();
  const targetLocale = locale === "zh-SG" ? "en-SG" : "zh-SG";
  const content = getSiteContent(locale);
  const isEnglishTarget = targetLocale === "en-SG";
  const fullLabel = isEnglishTarget ? content.switchToEnglish : content.switchToChinese;
  return <Link className="header-language" href={localizedPath(targetLocale, withoutLocale(pathname))} aria-label={fullLabel} title={fullLabel}><GlobeHemisphereWest size={21} weight="duotone" aria-hidden="true" /></Link>;
}

export function Header({ context }: { context?: CurrentContext }) {
  const pathname = usePathname();
  const locale = useLocale();
  const content = getSiteContent(locale);
  const appPathname = withoutLocale(pathname);
  const [menuOpen, setMenuOpen] = useState(false);

  return <header className="site-header"><div className="container header-inner">
    <Link className="brand" href={localizedPath(locale, "/")} onClick={() => setMenuOpen(false)}><Image src="/assets/brand-mark.png" alt="" width={46} height={46} priority /><span className="brand-copy"><strong>{content.brand}</strong><span className="brand-tagline">{content.tagline}</span></span></Link>
    <button className="nav-toggle" type="button" aria-expanded={menuOpen} aria-controls="site-navigation" aria-label={menuOpen ? content.closeMenu : content.openMenu} onClick={() => setMenuOpen((current) => !current)}>{menuOpen ? <X size={23} /> : <List size={23} />}</button>
    <nav className={`site-nav ${menuOpen ? "is-open" : ""}`} id="site-navigation" aria-label={content.navigationLabel}>{content.navigation.map((item) => {
      const path = item.href.split(/[?#]/)[0];
      const isActive = path === "/pathways" ? appPathname === "/pathways" && item.href === "/pathways" : appPathname === path;
      return <Link className={isActive ? "is-active" : ""} aria-current={isActive ? "page" : undefined} href={localizedPath(locale, item.href)} key={item.href} onClick={() => setMenuOpen(false)}>{item.label}</Link>;
    })}</nav>
    <LanguageSwitch />
    <AccountControl context={context} />
  </div></header>;
}
