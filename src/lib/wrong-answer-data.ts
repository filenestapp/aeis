import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { API_INTERNAL_URL, SESSION_COOKIE_NAME } from "@/lib/server-api";
import { parseWrongAnswers, type WrongAnswer } from "./wrong-answer-contract";

export const resolveWrongAnswers = cache(async(studentId:string):Promise<{state:"ready";data:WrongAnswer[]}|{state:"unauthenticated"|"unavailable"}>=>{
  const token=(await cookies()).get(SESSION_COOKIE_NAME)?.value;if(!token)return {state:"unauthenticated"};
  try{const response=await fetch(`${API_INTERNAL_URL}/api/v1/students/${encodeURIComponent(studentId)}/wrong-answers`,{headers:{Authorization:`Bearer ${token}`},cache:"no-store"});if(response.status===401)return {state:"unauthenticated"};if(!response.ok)return {state:"unavailable"};const data=parseWrongAnswers(await response.json());return data?{state:"ready",data}:{state:"unavailable"};}catch{return {state:"unavailable"};}
});
