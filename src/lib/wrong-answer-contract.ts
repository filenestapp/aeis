export type WrongAnswer = {
  id: string; subject: string; grade: string; questionVersionId: string; questionStem: string;
  knowledgeDescription?: string; syllabusUrl?: string; knowledgeNodeKey?: string; knowledgeNodeTitle?: string; state: string; errorType: string;
  response: Record<string, unknown>; correctAnswer: Record<string, unknown>; score: number; maxScore: number;
  explanation: string; sourceType: string; firstErrorAt: string; lastErrorAt: string; nextRetestAt?: string;
  attemptCount: number; version: number; updatedAt: string;
};

function record(value: unknown): value is Record<string, unknown> { return Boolean(value && typeof value === "object" && !Array.isArray(value)); }

export function parseWrongAnswers(value: unknown): WrongAnswer[] | undefined {
  if (!record(value) || !Array.isArray(value.data)) return undefined;
  return value.data.filter((item): item is WrongAnswer => record(item) && typeof item.id === "string" && typeof item.questionStem === "string" && typeof item.state === "string" && typeof item.updatedAt === "string") as WrongAnswer[];
}
