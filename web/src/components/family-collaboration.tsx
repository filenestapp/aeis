"use client";

import { Check, CircleNotch, Copy, LinkSimple, Plus, ShieldCheck, Trash, UsersThree, WarningCircle } from "@phosphor-icons/react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { StudentProfile } from "@/lib/student-contract";
import { getFamilyContent, type FamilyContent } from "@/lib/family-content";
import { createIdempotencyKey } from "@/lib/idempotency-key";
import { useLocale } from "./locale-provider";
import { localizedPath } from "@/lib/locale";
import styles from "./family-collaboration.module.css";

type FamilyRole = keyof FamilyContent["roleLabels"];
type Family = { id: string; displayName: string; isDefaultName: boolean; role: FamilyRole; memberCount: number };
type Member = { id: string; userId: string; email: string; role: FamilyRole; status: string; studentIds: string[] };
type Invitation = { id: string; email: string; role: "guardian" | "student"; studentIds: string[]; status: "pending" | "accepted" | "expired" | "revoked"; expiresAt: string; acceptPath?: string; deliveryStatus?: string };
type DataJob = { id: string; jobType: "export" | "delete_student" | "delete_family"; status: "queued" | "running" | "succeeded" | "failed"; result?: Record<string, unknown>; createdAt: string; finishedAt?: string };
type NotificationPreference = { id: string; studentId?: string; eventType: string; channel: "email" | "push" | "in_app"; enabled: boolean; leadTimeMinutes?: number; quietHours?: Record<string, string> };

function idempotencyKey(prefix: string) {
  return createIdempotencyKey(prefix);
}

export function FamilyCollaboration({ initialFamily, initialStudents }: Readonly<{ initialFamily: Family; initialStudents: Pick<StudentProfile, "id" | "displayName">[] }>) {
  const locale = useLocale();
  const content = getFamilyContent(locale);
  const router = useRouter();
  const family = initialFamily;
  const notificationEvents = [
    { key: "plan_deadline", label: content.notificationEvents.planDeadline },
    { key: "learning_review_due", label: content.notificationEvents.learningReviewDue },
    { key: "family_invitation", label: content.notificationEvents.familyInvitation },
    { key: "academic_calendar_change", label: content.notificationEvents.academicCalendarChange },
    { key: "news_digest", label: content.notificationEvents.newsDigest },
  ] as const;
  const notificationChannels = [
    { key: "email" as const, label: content.notificationChannels.email },
    { key: "in_app" as const, label: content.notificationChannels.inApp },
    { key: "push" as const, label: content.notificationChannels.push },
  ];
  const [families, setFamilies] = useState<Family[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [privacyJobs, setPrivacyJobs] = useState<DataJob[]>([]);
  const [notificationPreferences, setNotificationPreferences] = useState<NotificationPreference[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"guardian" | "student">("guardian");
  const [selectedStudentIDs, setSelectedStudentIDs] = useState<string[]>([]);
  const [invitePath, setInvitePath] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const notificationGridRef = useRef<HTMLDivElement>(null);

  const canManage = family.role === "family_owner";
  const studentsByID = useMemo(() => new Map(initialStudents.map((student) => [student.id, student.displayName])), [initialStudents]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [familyResponse, membersResponse] = await Promise.all([
        fetch("/api/families", { cache: "no-store" }),
        fetch(`/api/families/${encodeURIComponent(family.id)}/members`, { cache: "no-store" }),
      ]);
      if (!familyResponse.ok || !membersResponse.ok) throw new Error("family data unavailable");
      const familyPayload = await familyResponse.json() as { data?: Family[] };
      const membersPayload = await membersResponse.json() as { data?: Member[] };
      setFamilies(Array.isArray(familyPayload.data) ? familyPayload.data : []);
      setMembers(Array.isArray(membersPayload.data) ? membersPayload.data : []);
      const preferencesResponse = await fetch(`/api/families/${encodeURIComponent(family.id)}/notification-preferences`, { cache: "no-store" });
      if (!preferencesResponse.ok) throw new Error("notification preferences unavailable");
      const preferencesPayload = await preferencesResponse.json() as { data?: NotificationPreference[] };
      setNotificationPreferences(Array.isArray(preferencesPayload.data) ? preferencesPayload.data : []);
      if (canManage) {
        const [invitationResponse, jobsResponse] = await Promise.all([
          fetch(`/api/families/${encodeURIComponent(family.id)}/invitations`, { cache: "no-store" }),
          fetch(`/api/families/${encodeURIComponent(family.id)}/data-jobs`, { cache: "no-store" }),
        ]);
        if (!invitationResponse.ok || !jobsResponse.ok) throw new Error("private family data unavailable");
        const invitationPayload = await invitationResponse.json() as { data?: Invitation[] };
        const jobsPayload = await jobsResponse.json() as { data?: DataJob[] };
        setInvitations(Array.isArray(invitationPayload.data) ? invitationPayload.data : []);
        setPrivacyJobs(Array.isArray(jobsPayload.data) ? jobsPayload.data : []);
      }
    } catch {
      setError(getFamilyContent(locale).serviceError);
    }
  }, [canManage, family.id, locale]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function switchFamily(familyID: string) {
    if (!familyID || familyID === family.id || busy) return;
    setBusy("switch");
    setError(null);
    try {
      const response = await fetch("/api/families/current", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ familyId: familyID }) });
      if (!response.ok) throw new Error("family switch failed");
      router.refresh();
    } catch { setError(content.switchError); } finally { setBusy(null); }
  }

  function toggleStudent(studentID: string) {
    setSelectedStudentIDs((current) => current.includes(studentID) ? current.filter((id) => id !== studentID) : role === "student" ? [studentID] : [...current, studentID]);
  }

  async function createInvitation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !email.trim() || selectedStudentIDs.length === 0) { setError(content.validationError); return; }
    setBusy("invite");
    setError(null);
    setInvitePath(null);
    try {
      const response = await fetch(`/api/families/${encodeURIComponent(family.id)}/invitations`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey("family-invite") },
        body: JSON.stringify({ email, role, studentIds: selectedStudentIDs, expiresInDays: 7 }),
      });
      const payload = await response.json() as { data?: Invitation & { acceptPath?: string }; error?: { code?: string } };
      if (!response.ok || !payload.data) throw new Error(payload.error?.code ?? "invite failed");
      setInvitePath(payload.data.acceptPath ?? null);
      setEmail("");
      setSelectedStudentIDs([]);
      await load();
    } catch { setError(content.serviceError); } finally { setBusy(null); }
  }

  async function revokeInvitation(invitationID: string) {
    if (busy) return;
    setBusy(`invitation:${invitationID}`);
    try {
      const response = await fetch(`/api/families/${encodeURIComponent(family.id)}/invitations/${encodeURIComponent(invitationID)}`, { method: "DELETE" });
      if (!response.ok) throw new Error("revoke failed");
      await load();
    } catch { setError(content.serviceError); } finally { setBusy(null); }
  }

  async function revokeMember(memberID: string) {
    if (busy) return;
    setBusy(`member:${memberID}`);
    try {
      const response = await fetch(`/api/families/${encodeURIComponent(family.id)}/members/${encodeURIComponent(memberID)}`, { method: "DELETE" });
      if (!response.ok) throw new Error("revoke failed");
      await load();
    } catch { setError(content.serviceError); } finally { setBusy(null); }
  }

  async function copyInvite() {
    if (!invitePath) return;
    try { await navigator.clipboard.writeText(`${window.location.origin}${invitePath}`); } catch { return; }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  async function requestPrivacyJob(type: DataJob["jobType"], studentID?: string) {
    if (busy) return;
    if (type === "delete_family" && !window.confirm(content.deleteFamilyConfirm)) return;
    if (type === "delete_student" && !window.confirm(content.deleteStudentConfirm)) return;
    setBusy(`privacy:${type}`);
    setError(null);
    try {
      const body = type === "export"
        ? { type }
        : type === "delete_family"
          ? { type, confirmation: "DELETE FAMILY" }
          : { type, studentId: studentID, confirmation: "DELETE STUDENT" };
      const response = await fetch(`/api/families/${encodeURIComponent(family.id)}/data-jobs`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey(`privacy-${type}`) },
        body: JSON.stringify(body),
      });
      const payload = await response.json() as { data?: DataJob; error?: { code?: string } };
      if (!response.ok || !payload.data) throw new Error(payload.error?.code ?? "privacy job failed");
      if (type === "export" && payload.data.result) {
        const blob = new Blob([JSON.stringify(payload.data.result, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `family-export-${new Date().toISOString().slice(0, 10)}.json`;
        anchor.click();
        URL.revokeObjectURL(url);
      }
      await load();
    } catch { setError(content.privacyJobError); } finally { setBusy(null); }
  }

  function notificationPreference(eventType: string, channel: NotificationPreference["channel"]) {
    return notificationPreferences.find((item) => !item.studentId && item.eventType === eventType && item.channel === channel);
  }

  async function toggleNotification(eventType: string, channel: NotificationPreference["channel"]) {
    if (busy) return;
    const current = notificationPreference(eventType, channel);
    setBusy(`notification:${eventType}:${channel}`);
    setError(null);
    try {
      const response = await fetch(`/api/families/${encodeURIComponent(family.id)}/notification-preferences`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventType,
          channel,
          enabled: !current?.enabled,
          leadTimeMinutes: current?.leadTimeMinutes ?? null,
          quietHours: current?.quietHours ?? {},
        }),
      });
      const payload = await response.json() as { data?: NotificationPreference; error?: { code?: string } };
      if (!response.ok || !payload.data) throw new Error(payload.error?.code ?? "notification update failed");
      setNotificationPreferences((items) => [...items.filter((item) => item.id !== payload.data?.id), payload.data as NotificationPreference]);
    } catch { setError(content.notificationError); } finally {
      setBusy(null);
      window.requestAnimationFrame(() => {
        if (notificationGridRef.current) notificationGridRef.current.scrollLeft = 0;
      });
    }
  }

  return <div className={styles.page}>
    <header className={styles.hero}><p className="eyebrow">{content.eyebrow}</p><h1>{content.title}</h1><p>{content.description}</p></header>
    {families.length > 1 && <section className={styles.familySwitcher}><label>{content.currentFamily}<select value={family.id} onChange={(event) => void switchFamily(event.target.value)} disabled={busy === "switch"}>{families.map((item) => <option value={item.id} key={item.id}>{item.displayName} · {content.roleLabels[item.role]}</option>)}</select></label>{busy === "switch" && <span><CircleNotch size={15} className={styles.spinner} />{content.switching}</span>}</section>}
    {error && <div className={styles.error} role="alert"><WarningCircle size={18} />{error}</div>}
    {canManage && <section className={styles.card} aria-labelledby="student-profiles-title"><div className={styles.heading}><div><p className="eyebrow">{content.studentProfiles}</p><h2 id="student-profiles-title">{content.studentProfiles}</h2><p>{content.studentProfilesBody}</p></div><UsersThree size={24} weight="duotone" /></div><div className={styles.studentProfiles}>{initialStudents.map((student) => <article className={styles.studentProfile} key={student.id}><span className={styles.studentAvatar}>{student.displayName.slice(0, 1).toUpperCase()}</span><div><strong>{student.displayName}</strong><span>{content.studentProfileReady}</span></div></article>)}{initialStudents.length < 6 && <Link className={styles.addStudent} href={localizedPath(locale, "/onboarding/students/new")}><Plus size={18} />{content.addStudent}</Link>}</div><p className={styles.studentCount}>{initialStudents.length} / 6 {content.studentCountLabel}</p></section>}
    <section className={styles.card} aria-labelledby="family-members-title"><div className={styles.heading}><div><p className="eyebrow">{content.membersEyebrow}</p><h2 id="family-members-title">{content.members}</h2></div><UsersThree size={24} weight="duotone" /></div><div className={styles.memberList}>{members.length === 0 && <p className={styles.empty}>{content.emptyMembers}</p>}{members.map((member) => <article key={member.id} className={styles.member}><div className={styles.avatar}>{member.email.slice(0, 1).toUpperCase()}</div><div className={styles.memberMain}><strong>{member.email}</strong><span>{content.roleLabels[member.role] ?? member.role}</span></div><div className={styles.scope}><span>{content.memberScope}</span><strong>{member.role === "family_owner" ? content.owner : member.studentIds.map((id) => studentsByID.get(id) ?? id).join(content.studentSeparator) || "—"}</strong></div>{canManage && member.role !== "family_owner" && member.status === "active" && <button type="button" className={styles.iconButton} onClick={() => void revokeMember(member.id)} disabled={busy === `member:${member.id}`} aria-label={`${content.revoke} ${member.email}`}>{busy === `member:${member.id}` ? <CircleNotch size={16} className={styles.spinner} /> : <Trash size={16} />}</button>}</article>)}</div></section>
    <section className={styles.card} aria-labelledby="notifications-title"><div className={styles.heading}><div><p className="eyebrow">{content.notificationsEyebrow}</p><h2 id="notifications-title">{content.notificationsTitle}</h2><p>{content.notificationsBody}</p></div><ShieldCheck size={24} weight="duotone" /></div><div className={styles.notificationGrid} ref={notificationGridRef}><div className={styles.notificationHeader}><span>{content.notificationType}</span>{notificationChannels.map((channel) => <span key={channel.key}>{channel.label}</span>)}</div>{notificationEvents.map((event) => <div className={styles.notificationRow} key={event.key}><strong>{event.label}</strong>{notificationChannels.map((channel) => { const preference = notificationPreference(event.key, channel.key); const action = `notification:${event.key}:${channel.key}`; return <button type="button" key={channel.key} className={`${styles.toggle} ${preference?.enabled ? styles.toggleOn : ""}`} aria-pressed={Boolean(preference?.enabled)} onMouseDown={(mouseEvent) => mouseEvent.preventDefault()} onClick={() => void toggleNotification(event.key, channel.key)} disabled={Boolean(busy)}>{busy === action ? <CircleNotch size={15} className={styles.spinner} /> : preference?.enabled ? content.enabled : content.disabled}</button>; })}</div>)}</div><p className={styles.notificationNote}>{content.notificationNote}</p></section>
    {canManage && <>
      <section className={styles.card} aria-labelledby="invite-title"><div className={styles.heading}><div><p className="eyebrow">{content.inviteEyebrow}</p><h2 id="invite-title">{content.inviteTitle}</h2><p>{content.inviteBody}</p></div><ShieldCheck size={24} weight="duotone" /></div><form className={styles.form} onSubmit={(event) => void createInvitation(event)}><label>{content.emailLabel}<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder={content.emailPlaceholder} autoComplete="email" /></label><label>{content.roleLabel}<select value={role} onChange={(event) => { setRole(event.target.value as "guardian" | "student"); setSelectedStudentIDs((current) => event.target.value === "student" ? current.slice(0, 1) : current); }}><option value="guardian">{content.guardian}</option><option value="student">{content.student}</option></select></label><fieldset><legend>{content.studentLabel}</legend><p>{content.studentHint}</p>{initialStudents.map((student) => <label key={student.id} className={styles.check}><input type="checkbox" checked={selectedStudentIDs.includes(student.id)} onChange={() => toggleStudent(student.id)} />{student.displayName}</label>)}</fieldset><button className={styles.primary} type="submit" disabled={busy === "invite"}>{busy === "invite" ? <CircleNotch size={17} className={styles.spinner} /> : <LinkSimple size={17} />}{busy === "invite" ? content.inviting : content.invite}</button></form>{invitePath && <div className={styles.success}><Check size={18} weight="bold" /><div><strong>{content.inviteSuccess}</strong><span>{content.inviteLink}</span><code>{invitePath}</code></div><button type="button" onClick={() => void copyInvite()}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? content.copied : content.copy}</button></div>}</section>
      <section className={styles.card} aria-labelledby="invitations-title"><div className={styles.heading}><div><p className="eyebrow">{content.invitationsEyebrow}</p><h2 id="invitations-title">{content.invitations}</h2></div></div><div className={styles.invitationList}>{invitations.length === 0 && <p className={styles.empty}>{content.emptyInvitations}</p>}{invitations.map((invitation) => <article className={styles.invitation} key={invitation.id}><div><strong>{invitation.email}</strong><span>{content.roleLabels[invitation.role]} · {invitation.studentIds.map((id) => studentsByID.get(id) ?? id).join(content.studentSeparator)}{invitation.deliveryStatus === "sent" ? ` · ${content.inviteSent}` : ""}</span></div><span className={`${styles.status} ${styles[invitation.status]}`}>{content[invitation.status]}</span>{invitation.status === "pending" && <button type="button" className={styles.iconButton} onClick={() => void revokeInvitation(invitation.id)} disabled={busy === `invitation:${invitation.id}`} aria-label={`${content.revoke} ${invitation.email}`}>{busy === `invitation:${invitation.id}` ? <CircleNotch size={16} className={styles.spinner} /> : <Trash size={16} />}</button>}</article>)}</div></section>
      <section className={styles.card} aria-labelledby="privacy-title"><div className={styles.heading}><div><p className="eyebrow">{content.privacyEyebrow}</p><h2 id="privacy-title">{content.privacyTitle}</h2><p>{content.privacyBody}</p></div><ShieldCheck size={24} weight="duotone" /></div><div className={styles.privacyActions}><button className={styles.primary} type="button" onClick={() => void requestPrivacyJob("export")} disabled={Boolean(busy)}>{busy === "privacy:export" ? <CircleNotch size={17} className={styles.spinner} /> : <Copy size={17} />}{busy === "privacy:export" ? content.exporting : content.exportData}</button><div className={styles.deleteRow}>{initialStudents.length === 0 ? <span className={styles.empty}>{content.noStudents}</span> : initialStudents.map((student) => <button className={styles.danger} type="button" key={student.id} onClick={() => void requestPrivacyJob("delete_student", student.id)} disabled={Boolean(busy)}>{busy === "privacy:delete_student" ? <CircleNotch size={16} className={styles.spinner} /> : <Trash size={16} />}{content.deleteStudent} · {student.displayName}</button>)}</div><button className={styles.danger} type="button" onClick={() => void requestPrivacyJob("delete_family")} disabled={Boolean(busy)}>{busy === "privacy:delete_family" ? <CircleNotch size={17} className={styles.spinner} /> : <Trash size={17} />}{busy === "privacy:delete_family" ? content.deleting : content.deleteFamily}</button></div>{privacyJobs.length > 0 && <div className={styles.jobHistory}><strong>{content.privacyJobHistory}</strong>{privacyJobs.slice(0, 5).map((job) => <div className={styles.job} key={job.id}><span>{job.jobType === "export" ? content.jobExport : job.jobType === "delete_family" ? content.jobDeleteFamily : content.jobDeleteStudent}</span><span className={`${styles.status} ${styles[job.status === "succeeded" ? "accepted" : job.status === "failed" ? "revoked" : "pending"]}`}>{job.status === "succeeded" ? content.jobSucceeded : job.status === "failed" ? content.jobFailed : content.jobQueued}</span></div>)}</div>}</section>
    </>}
    {!canManage && <aside className={styles.notice}><ShieldCheck size={21} /><p>{content.ownerOnly}</p></aside>}
  </div>;
}
