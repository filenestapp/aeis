export type PlanBand = "reach" | "match" | "safe";
export type PlanTrend = "harder" | "stable" | "easier" | "insufficient";
export type PlanConfidence = "high" | "medium" | "low";

export type PSLEPlanProfile = {
  stage: "p6";
  scoreLow: number;
  scoreHigh: number;
  postalCode: string;
  coedOnly: boolean;
  preferIp: boolean;
  ambition: "balanced" | "more_reach" | "safer";
  citizenship: string;
  studentLabel: string;
};

export type PlanEvidence = {
  id: string;
  kind: string;
  label: string;
  sourceDocumentId: number;
  url: string;
  retrievedAt: string;
  method: string;
};

export type PSLERecommendation = {
  institutionId: number;
  slug: string;
  name: string;
  band: PlanBand;
  programme: string;
  cutoffLow: number;
  cutoffHigh: number;
  academicYear: string;
  trend: PlanTrend;
  confidence: PlanConfidence;
  planningArea?: string;
  gender?: string;
  integratedProgramme: boolean;
  changed: boolean;
  evidence: PlanEvidence[];
};

export type PlanRisk = {
  code: string;
  severity: string;
  schoolName?: string;
  description?: string;
};

export type PSLEDecisionPlan = {
  scenario: "psle";
  version: number;
  profile: PSLEPlanProfile;
  recommendations: PSLERecommendation[];
  risks: PlanRisk[];
  appliedSteering: string[];
  limitations: string[];
  generatedAt: string;
  dataAsOf: string;
};

export type PSLEPlanResponse = { data: PSLEDecisionPlan };
