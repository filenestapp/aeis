"use client";

import Script from "next/script";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import { ANALYTICS_CONSENT_KEY } from "@/lib/analytics";
import { fullPageLoad, trackersLoaded } from "@/lib/analytics-boundary";
import styles from "./analytics.module.css";

type Consent = "granted" | "denied" | "unset" | "unknown";

const copy = {
  "zh-SG": { text: "我们使用 Google Analytics 和 Microsoft Clarity 了解家长怎样使用本站，用来改进页面。只有你同意后才会加载。", accept: "同意", decline: "不同意", label: "访问统计设置" },
  "en-SG": { text: "We use Google Analytics and Microsoft Clarity to understand how parents use this site so we can improve it. They load only if you agree.", accept: "Accept", decline: "Decline", label: "Analytics settings" },
} as const;

// IDs come from server env and are inserted into inline scripts, so only
// accept the published formats.
const GA_ID = /^G-[A-Z0-9]{4,20}$/;
const CLARITY_ID = /^[a-z0-9]{6,20}$/i;

function readConsent(): Consent {
  try {
    const value = window.localStorage.getItem(ANALYTICS_CONSENT_KEY);
    return value === "granted" || value === "denied" ? value : "unset";
  } catch {
    return "unset";
  }
}

function saveConsent(value: "granted" | "denied") {
  try {
    window.localStorage.setItem(ANALYTICS_CONSENT_KEY, value);
  } catch {
    // Private mode: the choice lasts for this page view only.
  }
}

export function Analytics({ gaId, clarityId }: Readonly<{ gaId?: string; clarityId?: string }>) {
  const locale = useLocale();
  const [consent, setConsent] = useState<Consent>("unknown");
  const ga = gaId && GA_ID.test(gaId) ? gaId : undefined;
  const clarity = clarityId && CLARITY_ID.test(clarityId) ? clarityId : undefined;

  useEffect(() => {
    const sync = () => setConsent(readConsent());
    sync();
    window.addEventListener("bestschool:analytics-consent-reset", sync);
    return () => window.removeEventListener("bestschool:analytics-consent-reset", sync);
  }, []);

  if (!ga && !clarity) return null;
  const text = copy[locale] ?? copy["zh-SG"];

  function choose(value: "granted" | "denied") {
    saveConsent(value);
    setConsent(value);
  }

  return <>
    {consent === "unset" && <div className={styles.banner} role="region" aria-label={text.label}>
      <p>{text.text}</p>
      <div><button type="button" className={styles.decline} onClick={() => choose("denied")}>{text.decline}</button><button type="button" className={styles.accept} onClick={() => choose("granted")}>{text.accept}</button></div>
    </div>}
    {consent === "granted" && ga && <>
      <Script id="ga-loader" src={`https://www.googletagmanager.com/gtag/js?id=${ga}`} strategy="afterInteractive" />
      <Script id="ga-config" strategy="afterInteractive">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('config','${ga}');`}</Script>
    </>}
    {consent === "granted" && clarity && <Script id="clarity-loader" strategy="afterInteractive">{`(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","${clarity}");`}</Script>}
  </>;
}

/**
 * Clears the stored choice so the banner asks again (footer link). Scripts that
 * already loaded only stop when the page is replaced, so reload in that case.
 */
export function resetAnalyticsConsent() {
  try {
    window.localStorage.removeItem(ANALYTICS_CONSENT_KEY);
  } catch {
    // Nothing stored.
  }
  if (trackersLoaded()) { fullPageLoad.again(); return; }
  window.dispatchEvent(new Event("bestschool:analytics-consent-reset"));
}
