"use client";
import { useRef, useState } from "react";
import { createIdempotencyKey } from "@/lib/idempotency-key";
import { getLearningToolsContent } from "@/lib/learning-tools-content";
import { useLocale } from "./locale-provider";
import styles from "./learning-tools.module.css";
type PhotoResult = { id: string; createdAt: string; items: Array<{number:string;question:string;studentAnswer:string;suggestedAnswer:string;verdict:string;explanation:string;topic:string;practice:string}> };
export function PhotoGrading({studentId}: {studentId:string}) {
  const locale=useLocale(),copy=getLearningToolsContent(locale);
  const [file,setFile]=useState<File|null>(null),[subject,setSubject]=useState("mathematics"),[busy,setBusy]=useState(false),[error,setError]=useState(""),[results,setResults]=useState<PhotoResult[]>([]);
  const retryKey=useRef("");
  function choose(value:File|null){setError("");retryKey.current="";if(value && (!['image/jpeg','image/png'].includes(value.type)||value.size>6*1024*1024)){setFile(null);setError(copy.invalid);return;}setFile(value);}
  async function grade(){
    if(!file||busy)return;setBusy(true);setError("");
    if(!retryKey.current)retryKey.current=createIdempotencyKey("photo-grading");
    const form=new FormData();form.set("photo",file);form.set("subject",subject);form.set("locale",locale);
    try{const response=await fetch(`/api/students/${encodeURIComponent(studentId)}/learning/photos`,{method:"POST",headers:{"Idempotency-Key":retryKey.current},body:form});const payload=await response.json();if(!response.ok){setError(payload.error?.code==="PHOTO_MODEL_NOT_CONFIGURED"?copy.unavailable:payload.error?.code==="PHOTO_INVALID"?copy.invalid:copy.failed);return;}if(!Array.isArray(payload.data?.items))throw new Error("Invalid photo result");setResults(current=>[payload.data,...current.filter(item=>item.id!==payload.data.id)]);retryKey.current="";setFile(null);}catch{setError(copy.failed);}finally{setBusy(false);}
  }
  async function history(){setBusy(true);setError("");try{const response=await fetch(`/api/students/${encodeURIComponent(studentId)}/learning/photos`);const payload=await response.json();if(!response.ok||!Array.isArray(payload.data))throw new Error("History unavailable");setResults(payload.data);}catch{setError(copy.failed);}finally{setBusy(false);}}
  return <section className={styles.panel} aria-label={copy.photoTitle}><h2>{copy.photoTitle}</h2><p>{copy.photoBody}</p><label>{copy.subjects[subject as keyof typeof copy.subjects]} <select aria-label="Subject" value={subject} disabled={busy} onChange={e=>{setSubject(e.target.value);retryKey.current="";}}>{Object.entries(copy.subjects).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label><div className={styles.actions}><label>{copy.camera}<input className={styles.file} type="file" accept="image/jpeg,image/png" capture="environment" disabled={busy} onChange={e=>choose(e.target.files?.[0]??null)}/></label><label>{copy.choose}<input className={styles.file} type="file" accept="image/jpeg,image/png" disabled={busy} onChange={e=>choose(e.target.files?.[0]??null)}/></label></div>{file&&<p>{file.name}</p>}<p className={styles.note}>{copy.photoNote}</p><div className={styles.actions}><button disabled={!file||busy} onClick={()=>void grade()}>{busy?copy.grading:copy.grade}</button><button disabled={busy} onClick={()=>void history()}>{copy.history}</button></div>{error&&<p className={styles.error} role="alert">{error}</p>}<div aria-live="polite">{results.map(result=><article key={result.id}><h3>{copy.pending} · {result.createdAt.slice(0,10)}</h3>{result.items.map((item,index)=><section className={styles.item} key={index}><strong>{item.number}. {item.question}</strong><p>{copy.verdicts[item.verdict as keyof typeof copy.verdicts]??copy.pending}</p><p>{copy.answer}: {item.studentAnswer}</p>{item.suggestedAnswer&&<p>{copy.suggested}: {item.suggestedAnswer}</p>}<p>{item.explanation}</p>{item.topic&&<p>{item.topic}</p>}{item.practice&&<p>{copy.transfer}: {item.practice}</p>}</section>)}</article>)}</div></section>;
}
