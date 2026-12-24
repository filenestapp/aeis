"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { track } from "@/lib/analytics";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, EnvelopeSimple, GoogleLogo, Key, SpinnerGap, WarningCircle } from "@phosphor-icons/react";
import { LegalAccountNotice } from "@/components/legal-provider";
import { useLocale } from "@/components/locale-provider";
import { isAPIError } from "@/lib/auth-contract";
import { getRegisterContent } from "@/lib/register-content";
import { localizedPath } from "@/lib/locale";
import styles from "@/app/(auth)/login/login.module.css";

type Step = "email" | "password";
type Status = "idle" | "submitting" | "error";

function safeNextPath(nextPath: string) {
  return nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/plan";
}

function withNext(path: string, nextPath: string) {
  return `${path}?next=${encodeURIComponent(safeNextPath(nextPath))}`;
}

export function RegisterForm({ nextPath = "", initialError = "" }: { nextPath?: string; initialError?: string }) {
  const locale = useLocale();
  const content = getRegisterContent(locale);
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [status, setStatus] = useState<Status>("idle");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [devCode, setDevCode] = useState("");
  const [message, setMessage] = useState(initialError === "google_failed" || initialError === "google_state_invalid" ? content.googleError : "");

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    setStatus("submitting");
    setMessage("");
    try {
      const response = await fetch("/api/auth/register/request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email.trim() }) });
      const payload: unknown = await response.json();
      if (!response.ok) {
        if (isAPIError(payload) && payload.error.code === "AUTH_EMAIL_INVALID") throw new Error("invalid_email");
        if (isAPIError(payload) && payload.error.code === "AUTH_RATE_LIMITED") throw new Error("rate_limited");
        throw new Error("generic");
      }
      const data = payload as { data?: { devCode?: string } };
      setDevCode(data.data?.devCode ?? "");
      setStep("password");
      setStatus("idle");
    } catch (error) {
      const code = error instanceof Error ? error.message : "generic";
      setMessage(code === "invalid_email" ? content.invalidEmail : code === "rate_limited" ? content.rateLimited : content.genericError);
      setStatus("error");
    }
  }

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    if (password !== confirmPassword) {
      setMessage(content.passwordMismatch);
      setStatus("error");
      return;
    }
    setStatus("submitting");
    setMessage("");
    try {
      const response = await fetch("/api/auth/register/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email.trim(), code: code.trim(), password }) });
      const payload: unknown = await response.json();
      if (!response.ok) {
        if (isAPIError(payload) && payload.error.code === "AUTH_REGISTRATION_CODE_INVALID") throw new Error("invalid_code");
        if (isAPIError(payload) && payload.error.code === "AUTH_EMAIL_EXISTS") throw new Error("email_exists");
        if (isAPIError(payload) && payload.error.code === "AUTH_PASSWORD_WEAK") throw new Error("weak_password");
        throw new Error("generic");
      }
      track("sign_up_complete");
      router.replace(safeNextPath(nextPath));
      router.refresh();
    } catch (error) {
      const errorCode = error instanceof Error ? error.message : "generic";
      setMessage(errorCode === "invalid_code" ? content.invalidCode : errorCode === "email_exists" ? content.emailExists : errorCode === "weak_password" ? content.weakPassword : content.genericError);
      setStatus("error");
    }
  }

  const googleHref = withNext("/api/auth/google/start", nextPath);
  return <>
    <div className={styles.formHeading}>
      <h2>{content.heading}</h2>
      <p>{content.headingBody}</p>
    </div>
    <div className={styles.registerSteps} aria-label={content.stepsLabel}><span className={step === "email" ? styles.activeStep : styles.doneStep}>{step === "email" ? "1" : <Check size={15} />}{content.emailStep}</span><span className={step === "password" ? styles.activeStep : ""}>2 {content.passwordStep}</span></div>
    {step === "email" ? <form className={styles.form} onSubmit={requestCode} noValidate>
      <label htmlFor="register-email">{content.emailLabel}</label>
      <div className={styles.inputWrap}><EnvelopeSimple size={20} /><input id="register-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder={content.emailPlaceholder} aria-describedby={message ? "register-error" : undefined} /></div>
      {message && <p className={styles.error} id="register-error" role="alert"><WarningCircle size={17} />{message}</p>}
      <button className={styles.submit} type="submit" disabled={status === "submitting" || !email.trim()}>{status === "submitting" ? <SpinnerGap className={styles.spinner} size={19} /> : <EnvelopeSimple size={19} weight="bold" />}{status === "submitting" ? content.sending : content.sendCode}</button>
    </form> : <form className={styles.form} onSubmit={createAccount} noValidate>
      <div className={styles.codeNotice}><span>{content.codeSent}</span><strong>{email}</strong>{devCode && <small>{content.devCode}：{devCode}</small>}</div>
      <label htmlFor="register-code">{content.codeLabel}</label>
      <div className={styles.inputWrap}><Key size={20} /><input id="register-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} required value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder={content.codePlaceholder} aria-describedby={message ? "register-error" : undefined} /></div>
      <label htmlFor="register-password">{content.passwordLabel}</label>
      <div className={styles.inputWrap}><Key size={20} /><input id="register-password" type="password" minLength={8} maxLength={72} autoComplete="new-password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder={content.passwordPlaceholder} aria-describedby={message ? "register-error" : undefined} /></div>
      <label htmlFor="register-confirm-password">{content.confirmPasswordLabel}</label>
      <div className={styles.inputWrap}><Key size={20} /><input id="register-confirm-password" type="password" minLength={8} maxLength={72} autoComplete="new-password" required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder={content.confirmPasswordPlaceholder} aria-describedby={message ? "register-error" : undefined} /></div>
      {message && <p className={styles.error} id="register-error" role="alert"><WarningCircle size={17} />{message}</p>}
      <button className={styles.submit} type="submit" disabled={status === "submitting" || !code || !password || !confirmPassword}>{status === "submitting" ? <SpinnerGap className={styles.spinner} size={19} /> : <ArrowRight size={19} />}{status === "submitting" ? content.creating : content.createAccount}</button>
      <button type="button" className={styles.textButton} onClick={() => { setStep("email"); setStatus("idle"); setMessage(""); }}>{content.resendCode}</button>
    </form>}
    <div className={styles.divider}><span>{content.divider}</span></div>
    <Link className={styles.googleButton} href={googleHref}><GoogleLogo size={20} weight="bold" />{content.google}</Link>
    <p className={styles.providerNote}>{content.googleNote}</p>
    <p className={styles.registerPrompt}><Link href={withNext(localizedPath(locale, "/login"), nextPath)}><ArrowLeft size={15} />{content.login}</Link></p>
    <p className={styles.securityNote}>{content.privacy}</p>
    <LegalAccountNotice className={styles.securityNote} />
  </>;
}
