"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { ArrowRight, CheckCircle, EnvelopeSimple, GoogleLogo, ShieldCheck, SpinnerGap, UsersThree, WarningCircle } from "@phosphor-icons/react";
import type { ChallengeResponse } from "@/lib/auth-contract";
import { isAPIError } from "@/lib/auth-contract";
import { loginContent as content } from "@/lib/login-content.zh-SG";
import styles from "@/app/(auth)/login/login.module.css";

type Status = "idle" | "submitting" | "sent" | "error";

function withNext(path: string, nextPath: string) {
  if (!nextPath || !nextPath.startsWith("/") || nextPath.startsWith("//")) return path;
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}next=${encodeURIComponent(nextPath)}`;
}

export function LoginForm({ nextPath = "" }: { nextPath?: string }) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");
  const [devVerifyURL, setDevVerifyURL] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    setStatus("submitting");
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
      setStatus("sent");
    } catch (error) {
      const code = error instanceof Error ? error.message : "generic";
      setMessage(code === "rate_limited" ? content.rateLimited : code === "invalid_email" ? content.invalidEmail : content.genericError);
      setStatus("error");
    }
  }

  if (status === "sent") {
    return <section className={styles.sentState} aria-live="polite">
      <CheckCircle size={42} weight="duotone" />
      <h2>{content.sentTitle}</h2>
      <p>{content.sentBody}</p>
      <strong>{email}</strong>
      {devVerifyURL && <Link className={styles.primaryAction} href={withNext(devVerifyURL, nextPath)}>{content.devLink}<ArrowRight size={18} /></Link>}
      <button type="button" className={styles.textButton} onClick={() => setStatus("idle")}>{content.resend}</button>
    </section>;
  }

  return <>
    <div className={styles.formHeading}>
      <h2>{content.signInTitle}</h2>
      <p>{content.signInDescription}</p>
    </div>
    <div className={styles.tabs} role="tablist" aria-label={content.signInTitle}>
      <button type="button" role="tab" aria-selected="true">{content.emailTab}</button>
      <button type="button" role="tab" aria-selected="false" disabled>{content.passwordTab}</button>
    </div>
    <form className={styles.form} onSubmit={submit} noValidate>
      <label htmlFor="login-email">{content.emailLabel}</label>
      <div className={styles.inputWrap}><EnvelopeSimple size={20} /><input id="login-email" name="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder={content.emailPlaceholder} aria-describedby={message ? "login-error" : undefined} /></div>
      {message && <p className={styles.error} id="login-error" role="alert"><WarningCircle size={17} />{message}</p>}
      <button className={styles.submit} type="submit" disabled={status === "submitting" || !email.trim()}>{status === "submitting" ? <SpinnerGap className={styles.spinner} size={19} /> : <EnvelopeSimple size={19} weight="bold" />}{status === "submitting" ? content.submitting : content.submit}</button>
    </form>
    <div className={styles.divider}><span>{content.divider}</span></div>
    <button className={styles.googleButton} type="button" disabled title={content.googleUnavailable}><GoogleLogo size={20} weight="bold" />{content.google}</button>
    <p className={styles.providerNote}>{content.googleUnavailable}</p>
    <section className={styles.inviteNote}><UsersThree size={24} weight="duotone" /><div><strong>{content.inviteTitle}</strong><p>{content.inviteBody}</p></div></section>
    <p className={styles.securityNote}><ShieldCheck size={16} />{content.securityNote}</p>
  </>;
}
