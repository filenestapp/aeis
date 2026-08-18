export type GradingReview = {
  id: string;
  studentId: string;
  attemptId: string;
  gradingRunId: string;
  status: "queued" | "in_review" | "approved" | "rejected" | string;
  reason: string;
  nodeKey?: string;
  questionStem: string;
  response: { value?: string | number };
  proposedScore?: number;
  proposedResult?: {
    source?: string;
    rubricVersion?: string;
    score?: number;
    maxScore?: number;
    confidence?: number;
    feedback?: string;
    criteria?: Array<{ id?: string; criterion?: string; score?: number; maxScore?: number; status?: string; evidence?: string }>;
  };
  finalScore?: number;
  finalMaxScore: number;
  reviewerNote?: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
};

export type GradingAppeal = {
  id: string;
  studentId: string;
  gradingReviewId: string;
  status: "submitted" | "in_review" | "accepted" | "rejected" | string;
  reason: string;
  requestedScore?: number;
  finalScore?: number;
  reviewScore?: number;
  reviewMaxScore: number;
  questionStem: string;
  reviewerNote?: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
};

export function parseGradingReviews(value: unknown): GradingReview[] | undefined {
  if (!value || typeof value !== "object" || !("data" in value)) return undefined;
  const data = (value as { data?: unknown }).data;
  if (!data || typeof data !== "object" || !("reviews" in data) || !Array.isArray((data as { reviews?: unknown }).reviews)) return undefined;
  return (data as { reviews: GradingReview[] }).reviews;
}

export function parseGradingAppeals(value: unknown): GradingAppeal[] | undefined {
  if (!value || typeof value !== "object" || !("data" in value)) return undefined;
  const data = (value as { data?: unknown }).data;
  if (!data || typeof data !== "object" || !("appeals" in data) || !Array.isArray((data as { appeals?: unknown }).appeals)) return undefined;
  return (data as { appeals: GradingAppeal[] }).appeals;
}
