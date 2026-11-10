import Link from "next/link";
import { ArrowRight, Check, LockKey, ShieldCheck, Sparkle } from "@phosphor-icons/react/dist/ssr";
import { useLocale } from "@/components/locale-provider";
import type { CurrentContext } from "@/lib/auth-session";
import { defaultFamilySubscription } from "@/lib/subscription-contract";
import { getSubscriptionContent } from "@/lib/subscription-content";
import { localizedPath } from "@/lib/locale";
import styles from "./subscription-overview.module.css";

function roleCopy(content: ReturnType<typeof getSubscriptionContent>, role: CurrentContext["family"]["role"]) {
  if (role === "family_owner") return content.roleOwner;
  if (role === "student") return content.roleStudent;
  return content.roleMember;
}

export function SubscriptionOverview({ context }: Readonly<{ context: CurrentContext }>) {
  const locale = useLocale();
  const content = getSubscriptionContent(locale);
  const snapshot = defaultFamilySubscription;
  return <div className={styles.page}>
    <header className={styles.hero}>
      <p className="eyebrow">{content.eyebrow}</p>
      <h1>{content.title}</h1>
      <p>{content.description}</p>
    </header>
    <div className={styles.grid}>
      <section className={`${styles.card} ${styles.current}`} aria-labelledby="current-access-title">
        <div className={styles.heading}><div><p className="eyebrow">01 · ACCESS</p><h2 id="current-access-title">{content.currentTitle}</h2></div><ShieldCheck size={26} weight="duotone" /></div>
        <p className={styles.body}>{content.currentBody}</p>
        <div className={styles.planRow}><strong className={styles.planName}>{snapshot.planName}</strong><span className={styles.status}>{content.statusLabels[snapshot.state]}</span><span className={styles.status}>{content.freeLabel}</span></div>
        <div className={styles.role}><ShieldCheck size={17} weight="duotone" /> <span>{context.family.displayName} · {roleCopy(content, context.family.role)}</span></div>
      </section>
      <section className={`${styles.card} ${styles.features}`} aria-labelledby="feature-title">
        <div className={styles.featureHeading}><p className="eyebrow">02 · ENTITLEMENTS</p><h2 id="feature-title">{content.featureTitle}</h2><p>{content.featureBody}</p></div>
        <div className={styles.featureList}>{snapshot.entitlements.map((feature) => {
          const isIncluded = feature.access === "included";
          const isPreview = feature.access === "preview";
          return <article className={styles.feature} key={feature.key}>
            <span className={`${styles.featureIcon} ${isPreview ? styles.preview : !isIncluded ? styles.comingSoon : ""}`}>{isIncluded ? <Check size={15} weight="bold" /> : isPreview ? <Sparkle size={15} weight="fill" /> : <LockKey size={14} />}</span>
            <div><strong>{feature.label}</strong><p>{feature.description}</p></div>
            <span className={`${styles.featureStatus} ${isPreview ? styles.preview : !isIncluded ? styles.comingSoon : ""}`}>{isIncluded ? content.included : isPreview ? content.preview : content.comingSoon}</span>
          </article>;
        })}</div>
      </section>
      <section className={`${styles.card} ${styles.beta}`} aria-labelledby="beta-title"><div><p className="eyebrow">03 · NEXT STEP</p><h2 id="beta-title">{content.betaTitle}</h2><p>{content.betaBody}</p></div><Link className={styles.action} href={localizedPath(locale, "/plan")}>{content.betaAction}<ArrowRight size={16} /></Link></section>
      <p className={styles.privacy}><ShieldCheck size={15} weight="duotone" /> {content.privacyNote}</p>
    </div>
  </div>;
}
