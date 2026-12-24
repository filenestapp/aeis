"use client";

import { useEffect, useMemo, useState } from "react";
import type { SyllabusChunk, SyllabusDocument } from "@/lib/api";
import { refreshSyllabus, refreshSyllabuses } from "@/lib/browser-api";
import styles from "./primary-syllabus-topic.module.css";

const subjectLabels: Record<string, string> = {
  all: "全部科目",
  english: "英语",
  chinese: "华文",
  malay: "马来文",
  tamil: "淡米尔文",
  mathematics: "数学",
  science: "科学",
  art: "美术",
  music: "音乐",
  physical_education: "体育",
  social_studies: "社会研究",
  character_and_citizenship_education: "公民教育",
};

function labelForSubject(subject: string) {
  return subjectLabels[subject] ?? subject;
}

function formatYear(year?: number) {
  return year ? `${year} 版本` : "未标注版本";
}

function formatGrades(grades: number[]) {
  if (!grades.length) return "未标注年级";
  if (grades.length === 1) return `P${grades[0]}`;
  return `P${grades[0]}–P${grades[grades.length - 1]}`;
}

function formatProgrammes(programmes: string[]) {
  const labels: Record<string, string> = { common: "共同课程", standard: "标准课程", foundation: "基础课程", higher: "高级课程" };
  return programmes.map((item) => labels[item] ?? item).join(" / ");
}

function excerpt(value: string) {
  const compact = value.replace(/\s+/g, " ").trim();
  return compact.length > 280 ? `${compact.slice(0, 280)}…` : compact;
}

function ChunkCard({ chunk }: { chunk: SyllabusChunk }) {
  return <article className={styles.chunkCard}><div className={styles.chunkMeta}><span>第 {chunk.pageStart}{chunk.pageEnd !== chunk.pageStart ? `–${chunk.pageEnd}` : ""} 页 · {formatGrades(chunk.grades)}</span><span>{chunk.tokenCount.toLocaleString("en-SG")} 个词</span></div><h3>{chunk.heading || "课程内容"}</h3><p>{excerpt(chunk.content)}</p></article>;
}

export function PrimarySyllabusTopic({ initialDocuments }: { initialDocuments: SyllabusDocument[] }) {
  const [documents, setDocuments] = useState(initialDocuments);
  const [subject, setSubject] = useState("all");
  const [grade, setGrade] = useState("all");
  const [includeHistory, setIncludeHistory] = useState(false);
  const [query, setQuery] = useState("");
  const [activeID, setActiveID] = useState<string | null>(null);
  const [chunks, setChunks] = useState<SyllabusChunk[]>([]);
  const [activeDocument, setActiveDocument] = useState<SyllabusDocument | null>(null);
  const [loading, setLoading] = useState(false);
  const [readerError, setReaderError] = useState("");

  const subjects = useMemo(() => ["all", ...Array.from(new Set(initialDocuments.map((item) => item.subject))).sort()], [initialDocuments]);
  const filtered = documents;
  const stats = useMemo(() => ({
    documents: initialDocuments.length,
    subjects: new Set(initialDocuments.map((item) => item.subject)).size,
    pages: initialDocuments.reduce((total, item) => total + item.pageCount, 0),
    chunks: initialDocuments.reduce((total, item) => total + item.chunkCount, 0),
  }), [initialDocuments]);

  const resetReader = () => {
    setActiveID(null);
    setActiveDocument(null);
    setChunks([]);
    setReaderError("");
    setLoading(false);
  };

  useEffect(() => {
    let disposed = false;
    const refresh = async () => {
      const result = await refreshSyllabuses({
        subject: subject === "all" ? undefined : subject,
        grade: grade === "all" ? undefined : Number(grade),
        q: query.trim(),
        current: !includeHistory,
        limit: 100,
      });
      if (!disposed && Array.isArray(result.data)) setDocuments(result.data);
    };
    refresh();
    return () => { disposed = true; };
  }, [grade, includeHistory, query, subject]);

  useEffect(() => {
    if (!activeID) return;
    let disposed = false;
    refreshSyllabus(activeID, query.trim(), grade === "all" ? undefined : Number(grade)).then((result) => {
      if (disposed) return;
      setActiveDocument(result?.data ?? null);
      setChunks(result?.chunks ?? []);
      setReaderError(result ? "" : "课程内容暂时无法加载，请稍后重试。");
      setLoading(false);
    });
    return () => { disposed = true; };
  }, [activeID, grade, query]);

  return <div className={styles.topic}>
    <section className={styles.hero}>
      <div><p className="eyebrow">CURRICULUM & LEARNING</p><h1>把教学大纲，变成孩子的学习地图。</h1><p>从课程目标开始，找到当前要掌握的能力，再连接题库、练习和复测。这里不是 PDF 下载页，而是面向学习规划的课程索引。</p></div>
      <div className={styles.heroCard}><span>已整理的课程资料</span><strong>{stats.documents} 份</strong><small>{stats.subjects} 个科目 · {stats.pages.toLocaleString("en-SG")} 页 · {stats.chunks.toLocaleString("en-SG")} 个检索分段</small></div>
    </section>

    <nav className={styles.subjectNav} aria-label="按科目浏览教学大纲">{subjects.map((item) => <button type="button" className={subject === item ? styles.activeSubject : ""} onClick={() => { setSubject(item); resetReader(); }} key={item}>{labelForSubject(item)}</button>)}</nav>

    <div className={styles.gradeControls}><div><span>选择年级</span><nav className={styles.gradeNav} aria-label="按年级浏览教学大纲">{["all", "1", "2", "3", "4", "5", "6"].map((item) => <button type="button" className={grade === item ? styles.activeGrade : ""} onClick={() => { setGrade(item); resetReader(); }} key={item}>{item === "all" ? "全部" : `P${item}`}</button>)}</nav></div><label className={styles.historyToggle}><input type="checkbox" checked={includeHistory} onChange={(event) => { setIncludeHistory(event.target.checked); resetReader(); }} /><span>同时查看历史版本</span></label></div>

    <section className={styles.librarySection}>
      <div className={styles.sectionHeading}><div><p className="eyebrow">BROWSE SYLLABUSES</p><h2>按科目和版本阅读</h2><p>先看最新版本，再用历史版本理解旧教材和试卷背景。</p></div><span>{filtered.length} 份资料</span></div>
      <label className={styles.search}><span>搜索科目或版本</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="例如：数学、English、2024" /></label>
      <div className={styles.documentGrid}>{filtered.map((document) => <button type="button" className={`${styles.documentCard} ${activeID === document.id ? styles.selectedCard : ""}`} onClick={() => { setActiveID(document.id); setActiveDocument(null); setLoading(true); setReaderError(""); }} key={document.id}><div className={styles.cardLabels}><span>{labelForSubject(document.subject)}</span>{document.isCurrent && <b>当前版本</b>}</div><h3>{document.title}</h3><p>{formatGrades(document.grades)} · {formatProgrammes(document.programmes)}</p><p>{formatYear(document.versionYear)} · {document.pageCount} 页 · {document.chunkCount} 个学习分段</p><strong>{activeID === document.id ? "正在阅读" : "查看课程内容 →"}</strong></button>)}</div>
      {filtered.length === 0 && <p className={styles.empty}>暂时没有匹配的课程资料，可以换一个科目或关键词。</p>}
    </section>

    {activeID && <section className={styles.reader} aria-live="polite">{activeDocument ? <><div className={styles.sectionHeading}><div><p className="eyebrow">CURRICULUM READER</p><h2>{activeDocument.title}</h2><p>{labelForSubject(activeDocument.subject)} · {formatGrades(activeDocument.grades)} · {formatProgrammes(activeDocument.programmes)} · {formatYear(activeDocument.versionYear)}</p></div>{loading && <span>正在加载…</span>}</div><div className={styles.chunkGrid}>{chunks.slice(0, 12).map((chunk) => <ChunkCard chunk={chunk} key={chunk.id} />)}</div>{chunks.length > 12 && <p className={styles.readerHint}>已展示前 12 个相关分段。继续搜索具体能力或关键词，可以缩小范围。</p>}{chunks.length === 0 && !loading && <p className={styles.empty}>没有找到匹配的课程分段。</p>}</> : <p className={styles.empty}>{readerError || "正在加载课程内容…"}</p>}</section>}

    <section className={styles.planningSection}><div><p className="eyebrow">FROM SYLLABUS TO ACTION</p><h2>专题的下一步</h2></div><div className={styles.planningGrid}><article><b>01</b><h3>定位目标</h3><p>用年级、科目和课程目标确认孩子当前应该掌握什么。</p></article><article><b>02</b><h3>连接题目</h3><p>将题库题目映射到课程分段，识别知识点覆盖和薄弱环节。</p></article><article><b>03</b><h3>形成计划</h3><p>把瓶颈拆成练习、反馈和复测，持续更新升学规划。</p></article></div></section>
  </div>;
}
