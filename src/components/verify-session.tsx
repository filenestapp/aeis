"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CheckCircle, SpinnerGap, WarningCircle } from "@phosphor-icons/react";
import { useLocale } from "@/components/locale-provider";
import { isAPIError } from "@/lib/auth-contract";
import { getLoginContent } from "@/lib/login-content";
import { localizedPath } from "@/lib/locale";
import styles from "@/app/(auth)/login/login.module.css";

function safeNextPath(nextPath: string) {
  return nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/plan";
}

export function VerifySession({ token, nextPath = "" }: { token: string; nextPath?: string }) {
  const locale = useLocale();
  const content = getLoginContent(locale);
  const started = useRef(false);
  const [status, setStatus] = useState<"verifying" | "success" | "error">("verifying");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    fetch("/api/auth/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    }).then(async (response) => {
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message = isAPIError(payload) && payload.error.code === "AUTH_SERVICE_UNAVAILABLE"
          ? content.genericError
          : content.verifyInvalidBody;
        throw new Error(message);
      }
      setStatus("success");
    }).catch((error: unknown) => {
      setMessage(error instanceof Error ? error.message : content.verifyInvalidBody);
      setStatus("error");
    });
  }, [token, content.genericError, content.verifyInvalidBody]);

  return <section className={styles.panel} aria-live="polite">
    {status === "verifying" && <div className={styles.sentState}><SpinnerGap className={styles.spinner} size={42} /><h2>{content.verifyingTitle}</h2><p>{content.verifyingBody}</p></div>}
    {status === "success" && <div className={styles.sentState}><CheckCircle size={42} weight="duotone" /><h2>{content.verifiedTitle}</h2><p>{content.verifiedBody}</p><Link className={styles.primaryAction} href={safeNextPath(nextPath)}>{content.openPlan}</Link></div>}
    {status === "error" && <div className={styles.sentState}><WarningCircle size={42} weight="duotone" /><h2>{content.verifyErrorTitle}</h2><p>{message}</p><Link className={styles.primaryAction} href={localizedPath(locale, "/login")}>{content.verifyAgain}</Link></div>}
  </section>;
}
