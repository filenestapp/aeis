import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppChrome } from "@/components/app-chrome";
import { resetAnalyticsConsent } from "@/components/analytics";
import { ANALYTICS_CONSENT_KEY } from "@/lib/analytics";
import { fullPageLoad } from "@/lib/analytics-boundary";
import type { LegalPolicy } from "@/lib/legal-policy";

let pathname = "/zh-SG";
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("next/script", () => ({ default: ({ id }: { id: string }) => <i data-testid={id} /> }));

const chrome = (signedIn = false) => <AppChrome signedIn={signedIn} locale="zh-SG" legal={{ published: false } as LegalPolicy} analytics={{ gaId: "G-TEST1234", clarityId: "abc123xyz" }}><p>content</p></AppChrome>;
const show = (path: string, signedIn = false) => { pathname = path; return render(chrome(signedIn)); };
const loaded = () => ["clarity-loader", "ga-loader", "ga-config"].filter((id) => screen.queryByTestId(id));

describe("analytics boundary", () => {
  let to: ReturnType<typeof vi.spyOn>;
  let again: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    window.localStorage.setItem(ANALYTICS_CONSENT_KEY, "granted");
    to = vi.spyOn(fullPageLoad, "to").mockImplementation(() => {});
    again = vi.spyOn(fullPageLoad, "again").mockImplementation(() => {});
  });
  afterEach(() => {
    delete (window as { clarity?: unknown }).clarity;
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
  });
  const startClarity = () => { (window as { clarity?: unknown }).clarity = () => {}; };

  it("loads on a public page after consent", () => {
    show("/zh-SG/schools");
    expect(loaded()).toHaveLength(3);
  });

  it.each(["/zh-SG/login", "/en-SG/register", "/invite/accept", "/auth/verify", "/zh-SG/onboarding/students/new", "/zh-SG/plan", "/account/family", "/learn", "/student/today", "/wrong-answers", "/ops/review"])("never loads on %s, even with consent", (path) => {
    show(path);
    expect(loaded()).toEqual([]);
  });

  it("never loads or asks on a public page for a signed-in visitor", () => {
    show("/zh-SG/schools", true);
    expect(loaded()).toEqual([]);
    window.localStorage.clear();
    show("/zh-SG/schools", true);
    expect(screen.queryByRole("region", { name: "访问统计设置" })).not.toBeInTheDocument();
  });

  it("does not load after client-side navigation out of a private page", () => {
    const view = show("/zh-SG/login");
    pathname = "/zh-SG/schools";
    view.rerender(chrome());
    expect(loaded()).toEqual([]);
  });

  it("turns a link into a private page into a full page load once a tracker runs", () => {
    show("/zh-SG");
    const link = document.createElement("a");
    link.href = "/zh-SG/login?next=%2Fplan";
    document.body.append(link);

    const before = fireEvent.click(link);
    expect(before).toBe(true);
    expect(to).not.toHaveBeenCalled();

    startClarity();
    expect(fireEvent.click(link)).toBe(false);
    expect(to).toHaveBeenCalledWith(`${window.location.origin}/zh-SG/login?next=%2Fplan`);

    to.mockClear();
    link.href = "/zh-SG/schools";
    fireEvent.click(link);
    expect(to).not.toHaveBeenCalled();
    link.remove();
  });

  it("reloads on back/forward into a private page before the router sees it", () => {
    show("/zh-SG");
    startClarity();
    const router = vi.fn();
    window.addEventListener("popstate", router);
    window.history.replaceState(null, "", "/zh-SG/plan");
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(again).toHaveBeenCalledTimes(1);
    expect(router).not.toHaveBeenCalled();
    window.history.replaceState(null, "", "/zh-SG/news");
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(router).toHaveBeenCalledTimes(1);
    window.removeEventListener("popstate", router);
  });

  it("does not render a private page next to a running tracker", () => {
    const view = show("/zh-SG");
    startClarity();
    pathname = "/zh-SG/plan";
    view.rerender(chrome());
    expect(screen.queryByText("content")).not.toBeInTheDocument();
    expect(again).toHaveBeenCalled();
  });

  it("stops running trackers when consent is withdrawn", () => {
    show("/zh-SG");
    startClarity();
    resetAnalyticsConsent();
    expect(window.localStorage.getItem(ANALYTICS_CONSENT_KEY)).toBeNull();
    expect(again).toHaveBeenCalledTimes(1);
  });
});
