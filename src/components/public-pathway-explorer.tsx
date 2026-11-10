"use client";

import Link from "next/link";
import { ArrowRight, CalendarBlank, CheckCircle, Circle, Flag, GraduationCap, Notebook, Scales, Sparkle, Star, Target } from "@phosphor-icons/react";
import { useState } from "react";
import { useLocale } from "@/components/locale-provider";
import { getPathwayContent, pathwayStageKeys, type PathwayStageKey } from "@/lib/pathway-content";
import { localizedPath } from "@/lib/locale";
import styles from "./public-pathway-explorer.module.css";

export function PublicPathwayExplorer({ initialStage }: Readonly<{ initialStage: string }>) {
  const locale = useLocale();
  const content = getPathwayContent(locale);
  const safeInitialStage = pathwayStageKeys.includes(initialStage as PathwayStageKey) ? initialStage as PathwayStageKey : "primary";
  const [activeStage, setActiveStage] = useState<PathwayStageKey>(safeInitialStage);
  const [activePathIndex, setActivePathIndex] = useState(0);
  const stage = content.stages[activeStage];
  const path = stage.pathways[activePathIndex] ?? stage.pathways[0];
  const stagePosition = pathwayStageKeys.indexOf(activeStage);
  const stageList = pathwayStageKeys.map((key) => ({ key, ...content.stages[key] }));
  const upcoming = [{ icon: Target, title: content.explorer.checkpoints[0], body: stage.checkpoints[0] }, { icon: Notebook, title: content.explorer.checkpoints[1], body: stage.checkpoints[1] }, { icon: CalendarBlank, title: content.explorer.checkpoints[2], body: stage.checkpoints[2] }];

  function selectStage(key: PathwayStageKey) {
    setActiveStage(key);
    setActivePathIndex(0);
  }

  return <section className={styles.explorer} aria-live="polite">
    <div className="container">
      <div className={styles.stageRail} aria-label={content.explorer.stageRailLabel}>
        {stageList.map((item, index) => <button type="button" className={item.key === activeStage ? styles.railActive : styles.railButton} aria-pressed={item.key === activeStage} onClick={() => selectStage(item.key)} key={item.key}><span>{item.key === activeStage ? <CheckCircle size={19} weight="fill" /> : <Circle size={19} />}</span><strong>{item.label}</strong><small>{index <= stagePosition ? content.explorer.currentViewing : content.explorer.publicEntry}</small></button>)}
      </div>

      <div className={styles.workspace}>
        <main className={styles.mainColumn}>
          <section className={styles.pathHeader}><div><p className="eyebrow">{content.explorer.mapEyebrow}</p><h2>{stage.title}</h2><p>{stage.description}</p></div><div className={styles.pathMeta}><span>{stage.current}</span><ArrowRight size={16} /><strong>{stage.target}</strong></div></section>
          <div className={styles.pathGrid}>
            {stage.pathways.map((item, index) => <button type="button" className={`${styles.pathCard} ${styles[item.tone]} ${index === activePathIndex ? styles.pathSelected : ""}`} onClick={() => setActivePathIndex(index)} aria-pressed={index === activePathIndex} key={item.title}><span className={styles.pathLabel}>{item.label}</span><span className={styles.pathIcon}>{item.tone === "challenge" ? <Star size={21} weight="duotone" /> : item.tone === "alternative" ? <Scales size={21} weight="duotone" /> : <GraduationCap size={21} weight="duotone" />}</span><strong>{item.title}</strong><small>{item.summary}</small><span className={styles.pathOpen}>{content.explorer.openConditions} <ArrowRight size={15} /></span></button>)}
          </div>

          <section className={styles.selectedPath} aria-labelledby="selected-path-title"><div className={styles.selectedHeading}><div><p className="eyebrow">{content.explorer.selectedEyebrow}</p><h2 id="selected-path-title">{path.title}</h2></div><span className={styles.publicBadge}><Sparkle size={14} />{content.explorer.publicExplanation}</span></div><p className={styles.selectedSummary}>{path.summary}</p><div className={styles.detailGrid}><div><h3>{content.explorer.confirm}</h3><ul>{path.conditions.map((item) => <li key={item}><CheckCircle size={17} />{item}</li>)}</ul></div><div><h3>{content.explorer.outputs}</h3><div className={styles.outputs}>{path.outputs.map((item) => <span key={item}>{item}</span>)}</div><p className={styles.noPromise}>{content.explorer.noPromise}</p></div></div><div className={styles.selectedActions}><Link href={localizedPath(locale, path.href)}>{path.action} <ArrowRight size={16} /></Link><Link href={localizedPath(locale, "/compare")}>{content.explorer.compare} <Scales size={16} /></Link></div></section>
        </main>

        <aside className={styles.sideColumn}>
          <section className={styles.nextCard}><div className={styles.sideHeading}><div><p className="eyebrow">{content.explorer.nextEyebrow}</p><h2>{content.explorer.nextTitle}</h2></div><Flag size={23} weight="duotone" /></div><ol>{upcoming.map((item, index) => { const Icon = item.icon; return <li key={item.title}><span>{index + 1}</span><Icon size={17} /><div><strong>{item.title}</strong><small>{item.body}</small></div></li>; })}</ol><Link href={localizedPath(locale, "/calendar")}>{content.explorer.calendar} <CalendarBlank size={15} /></Link></section>
          <section className={styles.alternativeCard}><Star size={22} weight="duotone" /><h2>{content.explorer.alternativeTitle}</h2><p>{content.explorer.alternativeDescription}</p><Link href={localizedPath(locale, "/login")}>{content.explorer.assess} <ArrowRight size={15} /></Link></section>
        </aside>
      </div>
    </div>
  </section>;
}
