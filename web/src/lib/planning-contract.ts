export type GoalState = "exploring" | "candidate" | "active" | "at_risk" | "achieved" | "archived";
export type GoalPriority = "primary" | "alternative" | "exploration";

export type GoalRequirement = {
  id: string;
  requirementKey: string;
  category: string;
  operator: string;
  target: Record<string, unknown>;
  effectiveYear?: number;
  hardRequirement: boolean;
  evidencePolicy: Record<string, unknown>;
  createdAt: string;
};

export type EducationGoal = {
  id: string;
  studentId: string;
  goalType: string;
  target: Record<string, unknown>;
  targetDate?: string;
  owner: "student" | "parent" | "shared";
  state: GoalState;
  priority: GoalPriority;
  reason?: string;
  ruleVersion: string;
  version: number;
  requirements: GoalRequirement[];
  createdAt: string;
  updatedAt: string;
};

export type PersistedPlanVersion = {
  id: string;
  version: number;
  snapshot: Record<string, unknown>;
  diff: Record<string, unknown>;
  generatedReason: string;
  dataAsOf?: string;
  createdAt: string;
};

export type DecisionPlan = {
  id: string;
  studentId: string;
  goalId: string;
  scenario: string;
  status: "draft" | "active" | "archived";
  ruleVersion: string;
  currentVersion: number;
  current?: PersistedPlanVersion;
  createdAt: string;
  updatedAt: string;
};

export type PlanningResolution =
  | { state: "ready"; data: { goals: EducationGoal[]; plan: DecisionPlan | null } }
  | { state: "unauthenticated" }
  | { state: "unavailable" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function unwrapData(value: unknown): unknown {
  return isRecord(value) ? value.data : undefined;
}

export function isEducationGoal(value: unknown): value is EducationGoal {
  return isRecord(value)
    && typeof value.id === "string"
    && typeof value.studentId === "string"
    && typeof value.goalType === "string"
    && isRecord(value.target)
    && typeof value.state === "string"
    && typeof value.priority === "string"
    && typeof value.version === "number"
    && Array.isArray(value.requirements);
}

export function isDecisionPlan(value: unknown): value is DecisionPlan {
  return isRecord(value)
    && typeof value.id === "string"
    && typeof value.studentId === "string"
    && typeof value.goalId === "string"
    && typeof value.currentVersion === "number";
}

export function parseGoals(value: unknown): EducationGoal[] | undefined {
  const data = unwrapData(value);
  if (!isRecord(data) || !Array.isArray(data.goals)) return undefined;
  return data.goals.every(isEducationGoal) ? data.goals : undefined;
}

export function parsePlan(value: unknown): DecisionPlan | null | undefined {
  const data = unwrapData(value);
  if (!isRecord(data) || !(data.plan === null || isDecisionPlan(data.plan))) return undefined;
  return data.plan as DecisionPlan | null;
}
