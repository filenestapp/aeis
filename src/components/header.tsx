"use client";

import Image from "next/image";
import Link from "next/link";
import { List, X } from "@phosphor-icons/react";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { siteContent } from "@/lib/site-content.zh-SG";

export function Header() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  return <header className="site-header"><div className="container header-inner">
    <Link className="brand" href="/" onClick={() => setMenuOpen(false)}><Image src="/assets/brand-mark.png" alt="" width={46} height={46} priority /><strong>{siteContent.brand}</strong></Link>
    <button className="nav-toggle" type="button" aria-expanded={menuOpen} aria-controls="site-navigation" aria-label={menuOpen ? siteContent.closeMenu : siteContent.openMenu} onClick={() => setMenuOpen((current) => !current)}>{menuOpen ? <X size={23} /> : <List size={23} />}</button>
    <nav className={`site-nav ${menuOpen ? "is-open" : ""}`} id="site-navigation" aria-label={siteContent.navigationLabel}>{siteContent.navigation.map((item) => {
      const path = item.href.split(/[?#]/)[0];
      const isActive = path === "/pathways" ? pathname === "/pathways" && item.href === "/pathways" : pathname === path;
      return <Link className={isActive ? "is-active" : ""} aria-current={isActive ? "page" : undefined} href={item.href} key={item.href} onClick={() => setMenuOpen(false)}>{item.label}</Link>;
    })}</nav>
    <Link className="header-cta" href="/login">{siteContent.browseSchools}</Link>
  </div></header>;
}
