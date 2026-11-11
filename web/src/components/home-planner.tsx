"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BookOpen, Buildings, CalendarBlank, ChartLineUp, CheckCircle, Compass, GraduationCap, MagnifyingGlass, MapPin, Notebook, Path, Scales, Sparkle, Student, Train, UsersThree } from "@phosphor-icons/react";
import { type FormEvent, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import type { School } from "@/lib/api";
import { track } from "@/lib/analytics";
import { cutoffSummaryLines, cutoffSummaryScale, formatCutoffSummary } from "@/lib/cutoff-summary";
import { schoolLabel } from "@/lib/school-labels";
import { getHomePlannerContent, type StageId, type TaskId } from "@/lib/home-planner-content";
import { localizedPath } from "@/lib/locale";
import styles from "./home-planner.module.css";

const stageDefinitions: Array<{ id: StageId; icon: typeof BookOpen }> = [
  { id: "primary", icon: BookOpen },
  { id: "secondary", icon: Buildings },
  { id: "polytechnic", icon: GraduationCap },
  { id: "university", icon: Student },
];

const taskDefinitions: Array<{ id: TaskId; icon: typeof Compass }> = [
  { id: "find", icon: MagnifyingGlass },
  { id: "compare", icon: Scales },
  { id: "admissions", icon: Notebook },
  { id: "path", icon: Path },
];

const answerPointIcons: Record<TaskId, Array<typeof Compass>> = {
  find: [UsersThree, Train, Sparkle, ArrowRight],
  compare: [CalendarBlank, Scales, ChartLineUp, CheckCircle],
  admissions: [UsersThree, MapPin, ChartLineUp, BookOpen],
  path: [Compass, CheckCircle, Path, CalendarBlank],
};

function genderLabel(school: School, content: ReturnType<typeof getHomePlannerContent>) {
  const gender = (school.gender || "").toUpperCase();
  if (gender.includes("BOYS")) return content.preview.gender.boys;
  if (gender.includes("GIRLS")) return content.preview.gender.girls;
  if (gender.includes("CO-ED")) return content.preview.gender.coed;
  return content.preview.gender.pending;
}

function inferTask(question: string, content: ReturnType<typeof getHomePlannerContent>): TaskId {
  const normalized = question.trim().toLowerCase();
  if (content.taskKeywords.compare.some((term) => normalized.includes(term))) return "compare";
  if (content.taskKeywords.find.some((term) => normalized.includes(term))) return "find";
  if (content.taskKeywords.admissions.some((term) => normalized.includes(term))) return "admissions";
  if (content.taskKeywords.path.some((term) => normalized.includes(term))) return "path";
  return "find";
}

export function HomePlanner({ schoolsByStage, schoolTotalsByStage, dataUpdatedAt }: { schoolsByStage: Record<string, School[]>; schoolTotalsByStage: Record<string, number>; dataUpdatedAt?: string }) {
  const locale = useLocale();
  const content = getHomePlannerContent(locale);
  const [stage, setStage] = useState<StageId>("secondary");
  const [task, setTask] = useState<TaskId>("admissions");
  const [question, setQuestion] = useState(content.tasks.admissions.question);
  const [submittedQuestion, setSubmittedQuestion] = useState("");
  const [answerVisible, setAnswerVisible] = useState(false);
  const [compareSlugs, setCompareSlugs] = useState<string[]>([]);

  const stages = stageDefinitions.map((item) => ({ ...item, ...content.stages[item.id] }));
  const tasks = taskDefinitions.map((item) => ({ ...item, ...content.tasks[item.id] }));
  const currentStage = stages.find((item) => item.id === stage) ?? stages[0];
  const currentTask = tasks.find((item) => item.id === task) ?? tasks[0];
  const answer = content.answers[task];
  const schools = schoolsByStage[stage] ?? [];
  const schoolTotal = schoolTotalsByStage[stage] || schools.length;
  const schoolsHref = localizedPath(locale, `/schools?level=${stage}`);
  const compareHref = localizedPath(locale, compareSlugs.length > 0 ? `/compare?${compareSlugs.map((slug) => `school=${encodeURIComponent(slug)}`).join("&")}` : "/compare");

  function selectTask(nextTask: TaskId) {
    const nextQuestion = content.tasks[nextTask].question;
    setTask(nextTask);
    setQuestion(nextQuestion);
    setSubmittedQuestion(nextQuestion);
    setAnswerVisible(true);
  }

  function selectStage(nextStage: StageId) {
    setStage(nextStage);
    setCompareSlugs([]);
  }

  function submitQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextQuestion = question.trim() || content.tasks[task].question;
    setTask(inferTask(nextQuestion, content));
    setQuestion(nextQuestion);
    setSubmittedQuestion(nextQuestion);
    setAnswerVisible(true);
  }

  function toggleCompare(slug: string) {
    if (!compareSlugs.includes(slug) && compareSlugs.length < 3) track("compare_add", { school: slug, from: "home" });
    setCompareSlugs((current) => current.includes(slug) ? current.filter((item) => item !== slug) : current.length < 3 ? [...current, slug] : current);
  }

  return <div className={styles.shell}>
    <section className={styles.hero} aria-labelledby="home-hero-title">
      <div className={styles.heroContent}>
        <h1 id="home-hero-title"><span>{content.hero.titleAccent}</span><br />{content.hero.title}</h1>
        <p className={styles.heroIntro}>{content.hero.description}</p>
        {dataUpdatedAt && <p className={styles.update}><CalendarBlank size={15} />{content.hero.updated(dataUpdatedAt)}</p>}
        <div className={styles.questionBox}>
          <form className={styles.questionBar} onSubmit={submitQuestion} role="search">
            <MagnifyingGlass size={28} weight="bold" aria-hidden="true" />
            <input aria-label={content.hero.questionLabel} value={question} onChange={(event) => setQuestion(event.target.value)} />
            <button type="submit">{content.hero.submit} <ArrowRight size={18} /></button>
          </form>
          <div className={styles.commonQuestions} aria-label={content.hero.commonQuestions}>
            <span>{content.hero.commonQuestions}</span>
            {tasks.slice(1).map((item) => <button type="button" key={item.id} onClick={() => selectTask(item.id)}>{item.question}</button>)}
          </div>
        </div>
      </div>
    </section>

    <section className={styles.taskGrid} aria-label={content.journey.heading}>
      {tasks.map((item, index) => { const Icon = item.icon; return <button type="button" className={styles.taskCard} key={item.id} onClick={() => selectTask(item.id)}><span className={styles.taskIcon}><Icon size={29} weight="duotone" /></span><span className={styles.taskCopy}><strong><b>{index + 1}.</b> {item.cardTitle}{item.note && <small> ({item.note})</small>}</strong><span>{item.cardDescription}</span></span><ArrowRight className={styles.taskArrow} size={22} /></button>; })}
    </section>

    {answerVisible && <section className={styles.answerCard} aria-live="polite" aria-label={content.answer.ariaLabel}>
      <div className={styles.answerHeading}><div><p className="eyebrow">{content.answer.eyebrow} · {currentTask.label}</p><h2>{answer.title}</h2>{submittedQuestion && <p className={styles.answeredQuestion}>{content.answer.answeredQuestion(submittedQuestion)}</p>}<p>{answer.intro}</p></div><Link href={schoolsHref} className={styles.answerLink}>{content.answer.link} <ArrowRight size={16} /></Link></div>
      <div className={styles.answerPoints}>{answer.points.map((point, index) => { const Icon = answerPointIcons[task][index] ?? Compass; return <article key={point.title}><Icon size={25} weight="duotone" /><div><strong>{point.title}</strong><p>{point.description}</p></div></article>; })}</div>
    </section>}

    <section className={styles.journeySection} aria-labelledby="stage-title">
      <div className={styles.journeyHeader}><h2 id="stage-title" className={styles.srOnly}>{content.journey.heading}</h2><span>{content.journey.publicNotice}</span></div>
      <div className={styles.previewLayout}>
        <div className={styles.previewColumn}>
          <div className={styles.journeyLine}>{stages.map((item, index) => { const Icon = item.icon; return <button type="button" key={item.id} className={stage === item.id ? styles.stageActive : styles.stage} aria-label={`${item.name} ${item.detail}`} aria-pressed={stage === item.id} onClick={() => selectStage(item.id)}><span className={styles.stageIcon}><Icon size={25} weight="duotone" /></span>{stage === item.id && <em>{content.journey.current}</em>}<strong>{item.name}</strong><small>{item.detail}</small>{index < stages.length - 1 && <i aria-hidden="true" />}</button>; })}</div>
          <section className={styles.preview} aria-labelledby="preview-title">
            <div className={styles.previewHeading}><div><h2 id="preview-title">{content.preview.heading(currentStage.name, currentStage.detail)}</h2><p>{content.preview.description}</p></div><Link href={schoolsHref}>{content.preview.moreSchools} <ArrowRight size={16} /></Link></div>
            {schoolTotal > 0 && <div className={styles.previewTabs}><span className={styles.tabActive}>{content.preview.total(schoolTotal)}</span></div>}
            <div className={styles.schoolTable} role="table" aria-label={content.preview.tableLabel}>
              <div className={styles.tableHeader} role="row">{content.preview.columns.map((column) => <span key={column}>{column}</span>)}</div>
              {schools.slice(0, 3).map((school) => <div className={styles.tableRow} role="row" key={school.slug}><div><strong>{school.name}</strong><small>{schoolLabel(locale, "level", school.level)}</small></div><span className={styles.typeTag}>{genderLabel(school, content)}</span><span>{school.planningArea || school.postalCode || content.preview.pending}</span>{school.cutoffSummary ? <span className={styles.referenceTag} title={formatCutoffSummary(school.cutoffSummary)}><small>{cutoffSummaryScale(school.cutoffSummary)}</small>{cutoffSummaryLines(school.cutoffSummary).map((line) => <span key={line}>{line}</span>)}</span> : <span>{content.preview.referenceUnavailable}</span>}<div className={styles.rowActions}><Link href={localizedPath(locale, `/schools/${school.slug}`)}>{content.preview.school}</Link><button type="button" className={compareSlugs.includes(school.slug) ? styles.compareActive : ""} aria-pressed={compareSlugs.includes(school.slug)} onClick={() => toggleCompare(school.slug)}>{compareSlugs.includes(school.slug) ? content.preview.compared : content.preview.compare}</button></div></div>)}
              {!schools.length && <p className={styles.noData}>{content.preview.noData}</p>}
            </div>
            <div className={styles.previewFooter}><span>{content.preview.disclaimer}</span>{compareSlugs.length > 0 && <Link href={compareHref}>{content.preview.compareSelected(compareSlugs.length)} <ArrowRight size={15} /></Link>}</div>
          </section>
        </div>
        <aside className={styles.profileCard} aria-labelledby="profile-card-title">
          <h2 id="profile-card-title">{content.profile.title}</h2><p>{content.profile.description}</p>
          <ul>{content.profile.benefits.map((benefit) => <li key={benefit}><CheckCircle size={17} weight="fill" />{benefit}</li>)}</ul>
          <Link href={localizedPath(locale, "/login")} className={styles.profileCta}>{content.profile.create} <ArrowRight size={18} /></Link><span className={styles.profileNote}>{content.profile.existing} <Link href={localizedPath(locale, "/login")}>{content.profile.login}</Link></span><Image className={styles.profileImage} src="/assets/family-journey.png" alt={content.profile.imageAlt} width={560} height={210} />
        </aside>
      </div>
    </section>

    <section className={styles.trustBar} aria-label={content.trust.ariaLabel}>
      {[CheckCircle, ChartLineUp, UsersThree].map((Icon, index) => { const item = content.trust.items[index]; return <div key={item.title}><Icon size={25} weight="duotone" /><span><strong>{item.title}</strong><small>{item.description}</small></span></div>; })}
    </section>
  </div>;
}
