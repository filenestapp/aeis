export type LearningQuestion = {
  id: string;
  position: number;
  itemType: "mcq" | "numeric" | "short_answer" | "structured" | string;
  stem: string;
  options: Array<{ id?: string; label?: string }>;
  maxScore: number;
  estimatedMinutes: number;
  difficulty: string;
  nodeKey?: string;
  nodeTitle?: string;
};

export type LearningAttempt = {
  id: string;
  position: number;
  status: string;
  response?: { value?: string | number; hintsUsed?: number };
  question: LearningQuestion;
  updatedAt: string;
  submittedAt?: string;
};

export type LearningSession = {
  id: string;
  studentId: string;
  goalId?: string;
  bottleneckId?: string;
  taskId?: string;
  assessmentFormId?: string;
  curriculumId: string;
  sessionType: string;
  subject: string;
  purpose: string;
  status: string;
  plannedMinutes: number;
  startedAt?: string;
  currentPosition: number;
  attempts: LearningAttempt[];
  createdAt: string;
  updatedAt: string;
};

export type AssessmentForm = {
  id: string;
  subject: string;
  grade: string;
  formKind: "stage_check" | "whole_paper" | string;
  title: string;
  mode: "online" | "print" | string;
  version: number;
  questionCount: number;
  totalMarks: number;
  durationMinutes: number;
  contentHash: string;
};

export type LearningSessionSummary = {
  id: string;
  sessionType: string;
  subject: string;
  status: string;
  purpose: string;
  updatedAt: string;
};

export type LearningTask = {
  id: string;
  taskType?: string;
  title: string;
  description: string;
  status: string;
  estimatedMinutes: number;
  metadata?: Record<string, unknown>;
  updatedAt: string;
};

export type MasterySnapshot = {
  subject?: string;
  syllabusVersion?: string;
  description?: string;
  sourceUrl?: string;
  nodeKey: string;
  nodeTitle: string;
  state: "unseen" | "developing" | "needs_review" | "secure" | string;
  attemptCount: number;
  confirmedCount: number;
  score: number;
  maxScore: number;
  ratio?: number;
  confidence?: number;
  lastObservedAt?: string;
  nextReviewAt?: string;
};

export type LearningPracticeRecommendation = {
  subject?: string;
  nodeKey: string;
  nodeTitle: string;
  state: string;
  reason: string;
  dueAt?: string;
};

export type LearningSubject = "mathematics" | "english" | "science" | string;

export type LearningAnalyticsTrendPoint = {
  date: string;
  sessions: number;
  answered: number;
  confirmed: number;
  score: number;
  maxScore: number;
};

export type LearningReviewAnalytics = {
  nodeKey: string;
  nodeTitle: string;
  state: string;
  status: string;
  priority: number;
  reason: string;
  dueAt: string;
  daysOverdue: number;
};

export type LearningReviewHistory = {
  nodeKey: string;
  nodeTitle: string;
  dueAt: string;
  completedAt: string;
  daysOverdue: number;
};

export type LearningAnalytics = {
  windowDays: number;
  from: string;
  to: string;
  summary: {
    completedSessions: number;
    answeredQuestions: number;
    confirmedAttempts: number;
    score: number;
    maxScore: number;
    ratio?: number;
    activeDays: number;
    plannedMinutes: number;
    dueReviews: number;
    scheduledReviews: number;
    startedReviews: number;
    completedReviews: number;
    completedOnTime: number;
  };
  trend: LearningAnalyticsTrendPoint[];
  reviews: LearningReviewAnalytics[];
  history: LearningReviewHistory[];
};

export type StudyPlan = {generatedAt:string;reviewOn:string;weeklyMinutes:number;budgetAssumed:boolean;assessedSkills:number;availableSkills:number;actions:Array<{sourceUrl?:string;description?:string;subject:string;nodeKey:string;nodeTitle:string;sessionType:string;reason:string;minutes:number}>};

export type LearningHome = {
  studyPlan?: StudyPlan;
  sessions: LearningSessionSummary[];
  recommendedTask?: LearningTask;
  recommendedPractice?: LearningPracticeRecommendation;
  mastery: MasterySnapshot[];
  reviewDueCount: number;
  availableSubjects: Array<{ subject: LearningSubject; stage: string; grade: string; syllabusVersion: string }>;
  assessments?: AssessmentForm[];
  analytics?: LearningAnalytics;
};

export type LearningResult = {
  sessionId: string;
  status: string;
  score: number;
  maxScore: number;
  answered: number;
  correct: number;
  reviewRequired?: boolean;
  pendingReviewCount?: number;
  ruleVersion: string;
};

export type LearningFeedbackCriterion = {
  id: string;
  criterion: string;
  score: number;
  maxScore: number;
  status: string;
  evidence: string;
};

export type LearningFeedbackItem = {
  attemptId: string;
  position: number;
  questionStem: string;
  nodeKey?: string;
  nodeTitle?: string;
  response: { value?: string | number };
  score: number;
  maxScore: number;
  method: string;
  status: string;
  confidence: number;
  masteryEligible: boolean;
  reviewRequired: boolean;
  feedback?: string;
  criteria: LearningFeedbackCriterion[];
  reviewId?: string;
  reviewStatus?: string;
  reviewReason?: string;
};

export type LearningFeedback = {
  sessionId: string;
  studentId: string;
  status: string;
  subject: string;
  purpose: string;
  items: LearningFeedbackItem[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function unwrap(value: unknown): Record<string, unknown> | undefined {
  if (!isRecord(value) || !isRecord(value.data)) return undefined;
  return value.data;
}

export function parseLearningHome(value: unknown): LearningHome | undefined {
  const data = unwrap(value);
  if (!data || !Array.isArray(data.sessions) || !Array.isArray(data.availableSubjects)) return undefined;
  return { ...data, assessments: Array.isArray(data.assessments) ? data.assessments : [] } as unknown as LearningHome;
}

export function parseLearningSession(value: unknown): LearningSession | undefined {
  const data = unwrap(value);
  if (!data || typeof data.id !== "string" || !Array.isArray(data.attempts)) return undefined;
  return data as unknown as LearningSession;
}

export function parseLearningResult(value: unknown): LearningResult | undefined {
  const data = unwrap(value);
  if (!data || typeof data.sessionId !== "string" || typeof data.score !== "number") return undefined;
  return data as unknown as LearningResult;
}

export function parseLearningFeedback(value: unknown): LearningFeedback | undefined {
  const data = unwrap(value);
  if (!data || typeof data.sessionId !== "string" || !Array.isArray(data.items)) return undefined;
  return data as unknown as LearningFeedback;
}
