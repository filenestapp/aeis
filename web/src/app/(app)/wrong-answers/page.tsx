import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { WrongAnswerLibrary } from "@/components/wrong-answer-library";
import { resolveCurrentContext } from "@/lib/auth-session";
import { resolveStudentList } from "@/lib/student-data";
import { resolveWrongAnswers } from "@/lib/wrong-answer-data";
import { getWrongAnswerContent } from "@/lib/wrong-answer-content";
import { getRequestLocale } from "@/lib/request-locale";
import { localizedPath } from "@/lib/locale";

export async function generateMetadata():Promise<Metadata>{const locale=await getRequestLocale();return {title:getWrongAnswerContent(locale).title,robots:{index:false,follow:false}};}
export default async function WrongAnswersPage(){const locale=await getRequestLocale();const context=await resolveCurrentContext();if(context.state!=="authenticated")redirect(localizedPath(locale,"/login"));const students=await resolveStudentList();if(students.state!=="ready")return null;const student=students.data.students.find(item=>item.id===students.data.currentStudentId)??students.data.students[0];if(!student||student.onboardingStatus!=="completed")redirect(localizedPath(locale,"/onboarding/students/new"));const result=await resolveWrongAnswers(student.id);if(result.state!=="ready")return <main><p>{getWrongAnswerContent(locale).error}</p></main>;return <WrongAnswerLibrary studentId={student.id} initialItems={result.data}/>;}
