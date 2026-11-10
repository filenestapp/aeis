export type GrowthTaskStatus = "todo" | "in_progress" | "completed" | "skipped";

export type GrowthGap = {
  id: string;
  goalId: string;
  requirementId?: string;
  gapKey: string;
  status: string;
  target: Record<string, unknown>;
  current: Record<string, unknown>;
  evidenceCount: number;
  confidence: string;
  deadline?: string;
  controllability: string;
  impact: string;
  urgency: string;
  ruleVersion: string;
  updatedAt: string;
};

export type GrowthBottleneck = {
  id: string;
  goalId: string;
  gapId: string;
  category: string;
  state: string;
  rank: string;
  impact: string;
  urgency: string;
  controllability: string;
  evidenceWeight: number;
  priorityReason: string;
  hypothesis: string;
  evidence: unknown[];
  updatedAt: string;
};

export type GrowthIntervention = {
  id: string;
  bottleneckId: string;
  status: string;
  title: string;
  hypothesis: string;
  objective: string;
  successCriteria: string;
  reassessment: string;
  fallback: string;
  loadMinutes: number;
  owner: string;
  startDate?: string;
  dueDate?: string;
  updatedAt: string;
};

export type GrowthTask = {
  id: string;
  goalId: string;
  bottleneckId: string;
  interventionId: string;
  position: number;
  taskType: string;
  title: string;
  description: string;
  status: GrowthTaskStatus;
  estimatedMinutes: number;
  dueDate?: string;
  owner: string;
  successCriteria: string;
  metadata: Record<string, unknown>;
  completedAt?: string;
  updatedAt: string;
};

export type StudentGrowth = {
  status: "not_started" | "action_required" | "evidence_collected" | string;
  gaps: GrowthGap[];
  bottlenecks: GrowthBottleneck[];
  activeBottleneck?: GrowthBottleneck;
  intervention?: GrowthIntervention;
  tasks: GrowthTask[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function isTask(value: unknown): value is GrowthTask {
  return isRecord(value) && typeof value.id === "string" && typeof value.title === "string"
    && typeof value.status === "string" && typeof value.updatedAt === "string";
}

export function parseGrowth(value: unknown): StudentGrowth | undefined {
  if (!isRecord(value) || !isRecord(value.data)) return undefined;
  const data = value.data;
  if (!Array.isArray(data.tasks) || !data.tasks.every(isTask)) return undefined;
  if (!Array.isArray(data.gaps) || !Array.isArray(data.bottlenecks)) return undefined;
  return data as unknown as StudentGrowth;
}
