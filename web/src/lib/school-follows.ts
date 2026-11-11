export type FollowedSchool = { slug: string; name: string; level: string; createdAt: string };
export type SchoolFollows = { schools: FollowedSchool[]; remindersEnabled: boolean };

export type FollowsResult = { status: "ok"; data: SchoolFollows } | { status: "unauthenticated" } | { status: "error" };

async function read(response: Response): Promise<FollowsResult> {
  if (response.status === 401) return { status: "unauthenticated" };
  if (!response.ok) return { status: "error" };
  const payload = await response.json() as { data?: SchoolFollows };
  return payload.data ? { status: "ok", data: payload.data } : { status: "error" };
}

export async function fetchSchoolFollows(): Promise<FollowsResult> {
  try {
    return await read(await fetch("/api/school-follows", { cache: "no-store" }));
  } catch {
    return { status: "error" };
  }
}

export async function setSchoolFollow(slug: string, follow: boolean): Promise<FollowsResult> {
  try {
    return await read(await fetch(`/api/school-follows/${encodeURIComponent(slug)}`, { method: follow ? "PUT" : "DELETE" }));
  } catch {
    return { status: "error" };
  }
}
