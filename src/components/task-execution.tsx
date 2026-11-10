"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowClockwise, ArrowRight, CheckCircle, Circle, Clock, WarningCircle } from "@phosphor-icons/react";
import { useLocale } from "./locale-provider";
import { parseGrowth, type GrowthTask, type StudentGrowth } from "@/lib/growth-contract";
import type { LearningHome } from "@/lib/learning-contract";
import { getTaskExecutionContent, getWrongAnswersLabel } from "@/lib/task-execution-content";
import { learningRequestForTask } from "@/lib/task-execution";
import { createIdempotencyKey } from "@/lib/idempotency-key";
import { localizedPath } from "@/lib/locale";
import styles from "./task-execution.module.css";

export function TaskExecution({studentId,goalId,onReview,baselineSessions=0}:{studentId:string;goalId?:string;onReview?:()=>void;baselineSessions?:number}){
  const locale=useLocale(),content=getTaskExecutionContent(locale),router=useRouter();
  const [data,setData]=useState<{growth:StudentGrowth;learning:LearningHome}|null>(null);
  const [busy,setBusy]=useState<string|null>(null),[error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  const lock=useRef(false),keys=useRef(new Map<string,string>());
  async function read(signal?:AbortSignal){
    const [growthResponse,learningResponse]=await Promise.all([fetch(`/api/students/${studentId}/growth`,{cache:"no-store",signal}),fetch(`/api/students/${studentId}/learning`,{cache:"no-store",signal})]);
    if(!growthResponse.ok || !learningResponse.ok)throw new Error("LOAD_FAILED");
    const growth=parseGrowth(await growthResponse.json());
    const learning=(await learningResponse.json()).data as LearningHome;
    if(!growth || !Array.isArray(learning?.sessions) || !Array.isArray(learning?.availableSubjects))throw new Error("LOAD_FAILED");
    return {growth,learning};
  }
  useEffect(()=>{
    const controller=new AbortController();
    void read(controller.signal).then(setData).catch(()=>{if(!controller.signal.aborted)setError(content.loadingFailed);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  // The mounted instance is keyed by student and plan version by its parent.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[studentId]);
  async function refresh(){
    if(lock.current)return;lock.current=true;setBusy("refresh");setError("");
    try{setData(await read());}catch{setError(content.loadingFailed);}finally{lock.current=false;setBusy(null);}
  }
  function message(code:string){
    if(code==="TASK_VERSION_CONFLICT")return content.conflict;
    if(code==="LEARNING_SUBJECT_NOT_READY" || code==="LEARNING_CONTENT_EMPTY")return content.noSubject;
    if(code==="LEARNING_TASK_CLOSED")return content.closed;
    if(code==="LEARNING_TASK_INCOMPATIBLE" || code==="TASK_LEARNING_REQUIRED")return content.incompatible;
    return content.failed;
  }
  async function act(task:GrowthTask){
    if(lock.current)return;lock.current=true;setBusy(task.id);setError("");
    const learningRequest=learningRequestForTask(task);
    const path=learningRequest?`/api/students/${studentId}/learning`:`/api/tasks/${task.id}`;
    const body=JSON.stringify(learningRequest??{status:task.status==="completed"?"todo":"completed",expectedUpdatedAt:task.updatedAt});
    const identity=path+body;
    if(!keys.current.has(identity))keys.current.set(identity,createIdempotencyKey("task-execute"));
    try{
      const response=await fetch(path,{method:learningRequest?"POST":"PATCH",headers:{"Content-Type":"application/json","Idempotency-Key":keys.current.get(identity)!},body,signal:AbortSignal.timeout(120000)});
      const payload=await response.json();
      if(!response.ok){setError(message(payload.error?.code));return;}
      if(learningRequest){
        if(typeof payload.data?.id!=="string")throw new Error("SESSION_MISSING");
        keys.current.delete(identity);
        router.push(localizedPath(locale,`/learn/session/${payload.data.id}`));
      }else{
        const growth=parseGrowth(payload);if(!growth)throw new Error("TASK_RESPONSE_INVALID");
        keys.current.delete(identity);setData(previous=>previous?{...previous,growth}:null);router.refresh();
      }
    }catch{setError(content.failed);}finally{lock.current=false;setBusy(null);}
  }
  const tasks=(data?.growth.tasks??[]).filter(task=>!goalId||task.goalId===goalId);
  const completed=tasks.filter(task=>task.status==="completed").length;
  const recent=data?.learning.sessions.filter(session=>session.status==="graded").slice(0,3)??[];
  return <section className={styles.execution} aria-label={content.title}>
    <header><div><h3>{content.title}</h3><p>{content.introduction}</p></div><button type="button" disabled={Boolean(busy)||loading} onClick={refresh}><ArrowClockwise size={18}/>{content.refresh}</button></header>
    {loading?<p role="status">{content.loading}</p>:<div className={styles.columns}>
      <div><p className={styles.progress}>{data?.growth.intervention?.title==="growth.math_practice"?content.practicePhase:content.diagnosticPhase} · {completed} / {tasks.length} {content.completed}</p>
        {data && !data.learning.availableSubjects.length && <p className={styles.note}>{content.noContent}</p>}
        {!tasks.length && <p>{content.noTasks}</p>}
        <ol className={styles.tasks}>{tasks.map(task=>{
          const request=learningRequestForTask(task),code=task.metadata.code as keyof typeof content.titles;
          const available=!request || data?.learning.availableSubjects.some(item=>item.subject===request.subject);
          const done=task.status==="completed",isReview=task.taskType==="review";
          return <li key={task.id}>{done?<CheckCircle size={22} weight="fill"/>:task.status==="in_progress"?<Clock size={22}/>:<Circle size={22}/>}
            <div><strong>{isReview?content.manualReview:content.titles[code]??task.title}</strong><p>{isReview?content.manualReviewBody:content.descriptions[code]??task.description}</p><small>{task.estimatedMinutes} {content.minutes} · {content.statuses[task.status]}{task.dueDate && ` · ${task.dueDate}`}</small></div>
            {request&&done?<span className={styles.done}>{content.completed}</span>:task.status!=="skipped"&&<button type="button" disabled={Boolean(busy)||!available} title={!available?content.noSubject:undefined} onClick={()=>act(task)}>{request?(task.status==="in_progress"?content.resume:content.start):(done?content.undo:content.manualDone)}{request&&<ArrowRight size={15}/>}</button>}
          </li>;
        })}</ol><p className={styles.note}>{content.autoComplete}</p>
      </div>
      <aside><h4>{content.evidence}</h4><dl><div><dt>{content.sessions}</dt><dd>{data?.learning.analytics?.summary.completedSessions??0}</dd></div><div><dt>{content.answers}</dt><dd>{data?.learning.analytics?.summary.confirmedAttempts??0}</dd></div></dl>
        {(data?.learning.analytics?.summary.completedSessions??0)>baselineSessions&&<p>{content.newEvidence}</p>}
        {recent.map(session=><Link key={session.id} href={localizedPath(locale,`/learn/session/${session.id}/feedback`)}>{content.subjects[session.subject as keyof typeof content.subjects]??session.subject} · {content.feedback}<ArrowRight size={16}/></Link>)}
        {onReview?<button type="button" onClick={onReview}>{content.reviewPlan}<ArrowRight size={16}/></button>:<Link href={localizedPath(locale,"/plan")}>{content.reviewPlan}<ArrowRight size={16}/></Link>}<Link href={localizedPath(locale,"/wrong-answers")}>{getWrongAnswersLabel(locale)}<ArrowRight size={16}/></Link>
        <p className={styles.note}>{content.gradeNote}</p>
      </aside>
    </div>}
    {error&&<div className={styles.error} role="alert"><WarningCircle size={20}/><span>{error}</span><button type="button" disabled={Boolean(busy)} onClick={refresh}>{content.refresh}</button></div>}
  </section>;
}
