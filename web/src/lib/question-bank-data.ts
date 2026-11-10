import "server-only";

import { cookies } from "next/headers";
import type { QuestionBankResult } from "@/lib/api";
import { API_INTERNAL_URL, SESSION_COOKIE_NAME } from "@/lib/server-api";

const emptyResult = (limit: number, offset: number): QuestionBankResult => ({
  data: [],
  meta: { limit, offset, count: 0, total: 0, answerCount: 0, pendingReview: 0 },
});

export async function resolveQuestionBank(params: {
  grade?: number;
  subject?: string;
  year?: number;
  q?: string;
  limit?: number;
  offset?: number;
} = {}): Promise<QuestionBankResult> {
  const limit = params.limit || 20;
  const offset = params.offset || 0;
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  if (!token) return emptyResult(limit, offset);

  const search = new URLSearchParams();
  if (params.grade) search.set("grade", String(params.grade));
  if (params.subject) search.set("subject", params.subject);
  if (params.year) search.set("year", String(params.year));
  if (params.q) search.set("q", params.q);
  search.set("limit", String(limit));
  if (offset) search.set("offset", String(offset));

  try {
    const response = await fetch(`${API_INTERNAL_URL}/api/v1/question-bank?${search}`, {
      headers: { Accept: "application/json", Authorization: `Bearer ${token}`, "User-Agent": "sg-school-web" },
      cache: "no-store",
    });
    if (!response.ok) return emptyResult(limit, offset);
    return await response.json() as QuestionBankResult;
  } catch {
    return emptyResult(limit, offset);
  }
}
