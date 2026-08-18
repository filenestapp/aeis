"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Bell,
  BookOpen,
  CheckCircle,
  ClipboardText,
  CalendarDots,
  CaretDown,
  ChartLineUp,
  GitBranch,
  HouseLine,
  MagnifyingGlass,
  SignOut,
  Sparkle,
  SquaresFour,
  UserCircle,
  UsersThree,
} from "@phosphor-icons/react";
import type { CurrentContext } from "@/lib/auth-session";
import type { StudentProfile } from "@/lib/student-contract";
import { appShellContent as content } from "@/lib/app-shell-content.zh-SG";
import styles from "./app-shell.module.css";

type NavigationItem = {
  label: string;
  href?: string;
  icon: typeof HouseLine;
};

const desktopNavigation: NavigationItem[] = [
  { label: content.navigation.plan, href: "/plan", icon: HouseLine },
  { label: content.navigation.today, href: "/student/today", icon: CheckCircle },
  { label: content.navigation.schools, href: "/schools", icon: MagnifyingGlass },
  { label: content.navigation.compare, href: "/compare", icon: ChartLineUp },
  { label: content.navigation.pathways, href: "/pathways", icon: GitBranch },
  { label: content.navigation.timeline, icon: CalendarDots },
  { label: content.navigation.learning, href: "/learn", icon: BookOpen },
];

const mobileNavigation: NavigationItem[] = [
  desktopNavigation[0],
  desktopNavigation[1],
  desktopNavigation[2],
  desktopNavigation[4],
  desktopNavigation[6],
  { label: content.navigation.more, icon: SquaresFour },
];

function NavigationLink({ item, compact = false }: { item: NavigationItem; compact?: boolean }) {
  const pathname = usePathname();
  const Icon = item.icon;
  const active = Boolean(item.href && (pathname === item.href || pathname.startsWith(`${item.href}/`)));
  const className = `${compact ? styles.mobileNavItem : styles.navItem} ${active ? styles.active : ""}`;
  if (!item.href) {
    return <span className={`${className} ${styles.disabled}`} aria-disabled="true" title={content.comingSoon}>
      <Icon size={compact ? 22 : 20} weight={active ? "fill" : "regular"} />
      <span>{item.label}</span>
    </span>;
  }
  return <Link className={className} href={item.href} aria-current={active ? "page" : undefined}>
    <Icon size={compact ? 22 : 20} weight={active ? "fill" : "regular"} />
    <span>{item.label}</span>
  </Link>;
}

function UserMenu({ context }: { context: CurrentContext }) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const familyName = context.family.isDefaultName ? content.familyFallback : context.family.displayName;

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  return <details className={styles.userMenu}>
    <summary aria-label={content.userMenu}>
      <span className={styles.avatar}>{context.user.email.slice(0, 1).toUpperCase()}</span>
      <span className={styles.userSummary}><strong>{familyName}</strong><small>{context.user.email}</small></span>
      <CaretDown size={15} />
    </summary>
      <div className={styles.userPopover}>
      <div className={styles.popoverIdentity}><UserCircle size={30} weight="duotone" /><div><strong>{familyName}</strong><span>{context.user.email}</span></div></div>
      <Link className={styles.userLink} href="/account/family"><UsersThree size={18} />{content.account}</Link>
      <Link className={styles.userLink} href="/account/subscription"><Sparkle size={18} />{content.subscription}</Link>
      {(context.family.role === "family_owner" || context.family.role === "guardian") && <Link className={styles.userLink} href="/ops/review"><ClipboardText size={18} />{content.navigation.reviewQueue}</Link>}
      <button type="button" onClick={signOut} disabled={signingOut}><SignOut size={18} />{signingOut ? content.signingOut : content.signOut}</button>
    </div>
  </details>;
}

type StudentSummary = Pick<StudentProfile, "id" | "displayName" | "currentStage" | "onboardingStatus">;

function StudentSelector({ students, currentStudentId, unavailable }: {
  students: StudentSummary[];
  currentStudentId?: string;
  unavailable: boolean;
}) {
  const router = useRouter();
  const [switching, setSwitching] = useState(false);
  const currentStudent = students.find((student) => student.id === currentStudentId) ?? students[0];

  async function selectStudent(studentID: string) {
    if (switching || studentID === currentStudent?.id) return;
    setSwitching(true);
    try {
      const response = await fetch("/api/students/current", {
        method: "PUT",
        headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ studentId: studentID }),
      });
      if (response.ok) router.refresh();
    } finally {
      setSwitching(false);
    }
  }

  const primaryText = unavailable ? content.studentUnavailable : currentStudent?.displayName ?? content.noStudent;
  const secondaryText = currentStudent
    ? currentStudent.onboardingStatus === "completed" ? content.completedStudent : content.draftStudent
    : content.currentStudent;

  return <details className={styles.studentSelector}>
    <summary className={styles.studentContext} aria-label={content.switchStudent}>
      <span>{secondaryText}</span><strong>{switching ? content.switchingStudent : primaryText}</strong><CaretDown size={15} />
    </summary>
    {!unavailable && students.length > 0 && <div className={styles.studentPopover}>
      {students.map((student) => <button key={student.id} type="button" onClick={() => selectStudent(student.id)} disabled={switching || student.id === currentStudent?.id}>
        <span>{student.displayName}</span><small>{student.onboardingStatus === "completed" ? content.completedStudent : content.draftStudent}</small>
      </button>)}
    </div>}
  </details>;
}

export function AppShell({ context, students = [], currentStudentId, studentDataUnavailable = false, immersive = false, children }: Readonly<{
  context: CurrentContext;
  students?: StudentSummary[];
  currentStudentId?: string;
  studentDataUnavailable?: boolean;
  immersive?: boolean;
  children: React.ReactNode;
}>) {
  const pathname = usePathname();
  if (immersive) return <div className={styles.immersiveShell}><main className={styles.immersiveContent}>{children}</main></div>;
  if (pathname.startsWith("/onboarding/")) {
    return <div className={styles.onboardingShell}>
      <header className={styles.onboardingHeader}>
        <Link href="/plan" className={styles.brand}><Image src="/assets/brand-mark.png" width={44} height={44} alt="" priority /><strong>{content.brand}</strong></Link>
        <Link className={styles.saveExit} href="/plan">{content.saveAndExit}</Link>
        <UserMenu context={context} />
      </header>
      <main>{children}</main>
    </div>;
  }
  return <div className={styles.shell}>
    <aside className={styles.sidebar}>
      <Link href="/plan" className={styles.brand}><Image src="/assets/brand-mark.png" width={44} height={44} alt="" priority /><strong>{content.brand}</strong></Link>
      <nav aria-label={content.navigationLabel}>{desktopNavigation.map((item) => <NavigationLink key={item.label} item={item} />)}</nav>
    </aside>
    <div className={styles.workspace}>
      <header className={styles.topbar}>
        <Link href="/plan" className={styles.mobileBrand}><Image src="/assets/brand-mark.png" width={38} height={38} alt="" priority /><strong>{content.brand}</strong></Link>
        <StudentSelector students={students} currentStudentId={currentStudentId} unavailable={studentDataUnavailable} />
        <button className={styles.notificationButton} type="button" disabled aria-label={content.notifications} title={content.comingSoon}><Bell size={21} /></button>
        <UserMenu context={context} />
      </header>
      <main className={styles.content}>{children}</main>
    </div>
    <nav className={styles.mobileNavigation} aria-label={content.navigationLabel}>
      {mobileNavigation.map((item) => <NavigationLink key={item.label} item={item} compact />)}
    </nav>
  </div>;
}
