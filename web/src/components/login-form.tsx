"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle, EnvelopeSimple, GoogleLogo, LockKey, ShieldCheck, SpinnerGap, UsersThree, WarningCircle } from "@phosphor-icons/react";
import { LegalAccountNotice } from "@/components/legal-provider";
import { useLocale } from "@/components/locale-provider";
import type { ChallengeResponse } from "@/lib/auth-contract";
import { isAPIError } from "@/lib/auth-contract";
import { getLoginContent } from "@/lib/login-content";
import { localizedPath } from "@/lib/locale";
import styles from "@/app/(auth)/login/login.module.css";

type Mode = "password" | "email";
type EmailStatus = "idle" | "submitting" | "sent" | "error";

function safeNextPath(nextPath: string) {
  return nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/plan";
}

function withNext(path: string, nextPath: string) {
  const safePath = safeNextPath(nextPath);
  return `${path}${path.includes("?") ? "&" : "?"}next=${encodeURIComponent(safePath)}`;
}

export function LoginForm({ nextPath = "", initialError = "" }: { nextPath?: string; initialError?: string }) {
  const locale = useLocale();
  const content = getLoginContent(locale);
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailStatus, setEmailStatus] = useState<EmailStatus>("idle");
  const [message, setMessage] = useState(initialError === "google_failed" || initialError === "google_state_invalid" ? content.googleError : initialError === "google_unavailable" ? content.googleUnavailable : "");
  const [devVerifyURL, setDevVerifyURL] = useState("");

  function selectMode(nextMode: Mode) {
    setMode(nextMode);
    setMessage("");
    setEmailStatus("idle");
    setDevVerifyURL("");
  }

  async function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    setMessage("");
    setEmailStatus("submitting");
    try {
      const response = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        if (isAPIError(payload) && payload.error.code === "AUTH_PASSWORD_INVALID") throw new Error("invalid_password");
        throw new Error("generic");
      }
      router.replace(safeNextPath(nextPath));
      router.refresh();
    } catch (error) {
      const code = error instanceof Error ? error.message : "generic";
      setMessage(code === "invalid_password" ? content.invalidPassword : content.genericError);
      setEmailStatus("error");
    }
  }

  async function submitEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    setEmailStatus("submitting");
    setMessage("");
    setDevVerifyURL("");
    try {
      const response = await fetch("/api/auth/challenges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        if (isAPIError(payload) && payload.error.code === "AUTH_RATE_LIMITED") throw new Error("rate_limited");
        if (isAPIError(payload) && payload.error.code === "AUTH_EMAIL_INVALID") throw new Error("invalid_email");
        throw new Error("generic");
      }
      const challenge = payload as ChallengeResponse;
      setDevVerifyURL(challenge.data.devVerifyUrl ?? "");
      setEmailStatus("sent");
    } catch (error) {
      const code = error instanceof Error ? error.message : "generic";
      setMessage(code === "rate_limited" ? content.rateLimited : code === "invalid_email" ? content.invalidEmail : content.genericError);
      setEmailStatus("error");
    }
  }

  if (mode === "email" && emailStatus === "sent") {
    return <section className={styles.sentState} aria-live="polite">
      <CheckCircle size={42} weight="duotone" />
      <h2>{content.sentTitle}</h2>
      <p>{content.sentBody}</p>
      <strong>{email}</strong>
      {devVerifyURL && <Link className={styles.primaryAction} href={withNext(devVerifyURL, nextPath)}>{content.devLink}<ArrowRight size={18} /></Link>}
      <button type="button" className={styles.textButton} onClick={() => setEmailStatus("idle")}>{content.resend}</button>
    </section>;
  }

  const googleHref = withNext("/api/auth/google/start", nextPath);
  return <>
    <div className={styles.formHeading}>
      <h2>{content.signInTitle}</h2>
      <p>{content.signInDescription}</p>
    </div>
    <div className={styles.tabs} role="tablist" aria-label={content.signInTitle}>
      <button type="button" role="tab" aria-selected={mode === "password"} onClick={() => selectMode("password")}>{content.passwordTab}</button>
      <button type="button" role="tab" aria-selected={mode === "email"} onClick={() => selectMode("email")}>{content.emailLinkTab}</button>
    </div>
    <form className={styles.form} onSubmit={mode === "password" ? submitPassword : submitEmail} noValidate>
      <label htmlFor="login-email">{content.emailLabel}</label>
      <div className={styles.inputWrap}><EnvelopeSimple size={20} /><input id="login-email" name="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder={content.emailPlaceholder} aria-describedby={message ? "login-error" : undefined} /></div>
      {mode === "password" && <>
        <label htmlFor="login-password">{content.passwordLabel}</label>
        <div className={styles.inputWrap}><LockKey size={20} /><input id="login-password" name="password" type="password" minLength={8} autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder={content.passwordPlaceholder} aria-describedby={message ? "login-error" : undefined} /></div>
      </>}
      {message && <p className={styles.error} id="login-error" role="alert"><WarningCircle size={17} />{message}</p>}
      <button className={styles.submit} type="submit" disabled={emailStatus === "submitting" || !email.trim() || (mode === "password" && !password)}>{emailStatus === "submitting" ? <SpinnerGap className={styles.spinner} size={19} /> : mode === "password" ? <LockKey size={19} weight="bold" /> : <EnvelopeSimple size={19} weight="bold" />}{emailStatus === "submitting" ? content.submitting : mode === "password" ? content.passwordSubmit : content.emailLinkSubmit}</button>
    </form>
    <div className={styles.divider}><span>{content.divider}</span></div>
    <Link className={styles.googleButton} href={googleHref}><GoogleLogo size={20} weight="bold" />{content.google}</Link>
    <p className={styles.providerNote}>{content.googleNote}</p>
    <p className={styles.registerPrompt}>{content.registerPrompt}<Link href={withNext(localizedPath(locale, "/register"), nextPath)}>{content.registerLink}<ArrowRight size={15} /></Link></p>
    <section className={styles.inviteNote}><UsersThree size={24} weight="duotone" /><div><strong>{content.inviteTitle}</strong><p>{content.inviteBody}</p></div></section>
    <p className={styles.securityNote}><ShieldCheck size={16} />{content.securityNote}</p>
    <LegalAccountNotice className={styles.securityNote} />
  </>;
}
