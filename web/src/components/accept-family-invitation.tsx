"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle, CircleNotch, GlobeHemisphereWest, LockKey, WarningCircle } from "@phosphor-icons/react";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import { getInvitationContent } from "@/lib/invitation-content";
import { getLoginContent } from "@/lib/login-content";
import { localizedPath } from "@/lib/locale";
import styles from "./accept-family-invitation.module.css";

type State = "loading" | "ready" | "unauthenticated" | "success" | "expired" | "used" | "mismatch" | "error";

export function AcceptFamilyInvitation() {
  const locale = useLocale();
  const content = getInvitationContent(locale);
  const loginContent = getLoginContent(locale);
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [state, setState] = useState<State>(token ? "ready" : "error");

  const accept = useCallback(async () => {
    if (!token) return;
    setState("loading");
    try {
      const response = await fetch(`/api/invitations/${encodeURIComponent(token)}/accept`, { method: "POST" });
      if (response.status === 401) { setState("unauthenticated"); return; }
      if (response.status === 410) { setState("expired"); return; }
      if (response.status === 409) { setState("used"); return; }
      if (response.status === 403) { setState("mismatch"); return; }
      if (!response.ok) throw new Error("accept failed");
      setState("success");
    } catch { setState("error"); }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    const timer = window.setTimeout(() => { void accept(); }, 0);
    return () => window.clearTimeout(timer);
  }, [accept, token]);

  return <main className={styles.page}><Link className={styles.languageSwitch} href={localizedPath(locale === "en-SG" ? "zh-SG" : "en-SG", "/invite/accept")} aria-label={locale === "en-SG" ? loginContent.switchToChinese : loginContent.switchToEnglish} title={locale === "en-SG" ? loginContent.switchToChinese : loginContent.switchToEnglish}><GlobeHemisphereWest size={21} weight="duotone" /></Link><section className={styles.card} aria-live="polite">
    {state === "loading" && <><CircleNotch size={48} className={styles.spinner} /><p className="eyebrow">{content.eyebrow}</p><h1>{content.accepting}</h1><p>{content.acceptBody}</p></>}
    {state === "ready" && <><LockKey size={48} weight="duotone" /><p className="eyebrow">{content.eyebrow}</p><h1>{content.acceptTitle}</h1><p>{content.acceptBody}</p><button type="button" className={styles.primary} onClick={() => void accept()}>{content.accept}<ArrowRight size={18} /></button></>}
    {state === "unauthenticated" && <><LockKey size={48} weight="duotone" /><p className="eyebrow">{content.eyebrow}</p><h1>{content.loginToAccept}</h1><p>{content.acceptMismatch}</p><Link className={styles.primary} href={localizedPath(locale, "/login")}>{content.loginToAccept}<ArrowRight size={18} /></Link></>}
    {state === "success" && <><CheckCircle size={52} weight="duotone" /><p className="eyebrow">{content.eyebrow}</p><h1>{content.acceptSuccess}</h1><p>{content.acceptBody}</p><Link className={styles.primary} href={localizedPath(locale, "/plan")}>{content.openWorkspace}<ArrowRight size={18} /></Link></>}
    {state === "expired" && <><WarningCircle size={48} weight="duotone" /><p className="eyebrow">{content.eyebrow}</p><h1>{content.acceptExpired}</h1><p>{content.acceptBody}</p></>}
    {state === "used" && <><WarningCircle size={48} weight="duotone" /><p className="eyebrow">{content.eyebrow}</p><h1>{content.acceptUsed}</h1><p>{content.acceptBody}</p></>}
    {state === "mismatch" && <><WarningCircle size={48} weight="duotone" /><p className="eyebrow">{content.eyebrow}</p><h1>{content.acceptMismatch}</h1><p>{content.acceptBody}</p></>}
    {state === "error" && <><WarningCircle size={48} weight="duotone" /><p className="eyebrow">{content.eyebrow}</p><h1>{content.acceptError}</h1><p>{content.acceptBody}</p></>}
  </section></main>;
}
