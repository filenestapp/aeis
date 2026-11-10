export type APIErrorDetail = {
  code: string;
  message: string;
  requestId?: string;
};

export type APIErrorEnvelope = {
  error: APIErrorDetail;
};

export type ChallengeResponse = {
  data: {
    status: "accepted";
    expiresAt: string;
    devVerifyUrl?: string;
  };
};

export type SessionUser = {
  id: string;
  email: string;
  locale: string;
  timezone: string;
};

export function isAPIError(value: unknown): value is APIErrorEnvelope {
  if (!value || typeof value !== "object" || !("error" in value)) return false;
  const error = (value as { error?: unknown }).error;
  return Boolean(error && typeof error === "object" && "code" in error && "message" in error);
}
