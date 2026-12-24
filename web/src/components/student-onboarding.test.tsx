import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LegalPolicyProvider } from "@/components/legal-provider";
import { StudentOnboarding } from "@/components/student-onboarding";
import type { StudentProfile } from "@/lib/student-contract";

const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

function profile(overrides: Partial<StudentProfile> = {}): StudentProfile {
  return {
    id: "student-1",
    familyId: "family-1",
    displayName: "Child One",
    currentStage: "p6",
    status: "active",
    onboardingStatus: "in_progress",
    onboardingStep: 1,
    profileVersion: 1,
    completeness: { completedGroups: 1, totalGroups: 5, percent: 20 },
    fields: {},
    createdAt: "2026-08-16T00:00:00Z",
    updatedAt: "2026-08-16T00:00:00Z",
    ...overrides,
  };
}

describe("StudentOnboarding", () => {
  beforeEach(() => {
    refresh.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("creates a consented student draft before moving to the stage step", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: profile() }), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    render(<StudentOnboarding atLimit={false} />);

    fireEvent.change(screen.getByLabelText("学生称呼"), { target: { value: "Child One" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /继续：学习阶段/ }));

    await waitFor(() => expect(screen.getByRole("heading", { name: "孩子现在处于哪个学习阶段？" })).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith("/api/students", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({
        displayName: "Child One",
        consent: { accepted: true, policyVersion: "2026-08-16" },
      }),
    }));
  });

  it("records the published policy version", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: profile() }), { status: 201, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    render(<LegalPolicyProvider policy={{ published: true, policyVersion: "2027-01-05" }}><StudentOnboarding atLimit={false} /></LegalPolicyProvider>);

    expect(screen.getByRole("link", { name: "隐私政策" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("学生称呼"), { target: { value: "Child One" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /继续：学习阶段/ }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).consent).toEqual({ accepted: true, policyVersion: "2027-01-05" });
  });

  it("saves blank location and result fields as explicit unknown values", async () => {
    const initial = profile({ onboardingStep: 2, profileVersion: 2 });
    const saved = profile({
      onboardingStep: 3,
      profileVersion: 3,
      completeness: { completedGroups: 4, totalGroups: 5, percent: 80 },
      fields: {
        citizenship: { key: "citizenship", status: "unknown", source: "user_provided", visibility: "family", confidence: "confirmed", version: 1, recordedAt: "2026-08-16T00:00:00Z" },
        postal_code: { key: "postal_code", status: "unknown", source: "user_provided", visibility: "family", confidence: "confirmed", version: 1, recordedAt: "2026-08-16T00:00:00Z" },
      },
    });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: saved }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    render(<StudentOnboarding initialStudent={initial} atLimit={false} />);

    fireEvent.change(screen.getByLabelText("身份"), { target: { value: "unknown" } });
    fireEvent.click(screen.getByRole("button", { name: /继续：目标偏好/ }));
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("学生性别"), { target: { value: "unknown" } });
    fireEvent.click(screen.getByRole("button", { name: /继续：目标偏好/ }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const request = fetchMock.mock.calls[0][1] as RequestInit;
    const body = JSON.parse(String(request.body));
    expect(body.fields).toEqual(expect.arrayContaining([
      { key: "citizenship", status: "unknown" },
      { key: "postal_code", status: "unknown" },
      { key: "current_school", status: "unknown" },
      { key: "estimated_psle_score", status: "unknown" },
    ]));
  });

  it("uses school search suggestions for the current-school field", async () => {
    const initial = profile({ onboardingStep: 2, profileVersion: 2 });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [{ slug: "teck-whye-primary", name: "Teck Whye Primary School", level: "primary", planningArea: "Choa Chu Kang" }] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })));
    render(<StudentOnboarding initialStudent={initial} atLimit={false} />);

    const schoolInput = screen.getByRole("combobox", { name: "目前学校" });
    fireEvent.focus(schoolInput);
    fireEvent.change(schoolInput, { target: { value: "teck" } });
    await waitFor(() => expect(screen.getByRole("option", { name: /Teck Whye Primary School/ })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("option", { name: /Teck Whye Primary School/ }));
    expect(schoolInput).toHaveValue("Teck Whye Primary School");
  });
});
