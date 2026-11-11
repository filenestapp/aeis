import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { Analytics } from "@/components/analytics";
import { ANALYTICS_CONSENT_KEY } from "@/lib/analytics";

function renderAnalytics(props: { gaId?: string; clarityId?: string }) {
  return render(<Analytics {...props} />);
}

describe("Analytics", () => {
  beforeEach(() => window.localStorage.clear());

  it("renders nothing when no analytics IDs are configured", () => {
    const { container } = renderAnalytics({});
    expect(container).toBeEmptyDOMElement();
  });

  it("asks for consent first and remembers the answer", () => {
    renderAnalytics({ gaId: "G-TEST1234", clarityId: "abc123xyz" });
    expect(screen.getByRole("region", { name: "访问统计设置" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "同意" }));
    expect(window.localStorage.getItem(ANALYTICS_CONSENT_KEY)).toBe("granted");
    expect(screen.queryByRole("region", { name: "访问统计设置" })).not.toBeInTheDocument();
  });

  it("does not ask again after the visitor declined", () => {
    window.localStorage.setItem(ANALYTICS_CONSENT_KEY, "denied");
    renderAnalytics({ gaId: "G-TEST1234" });
    expect(screen.queryByRole("region", { name: "访问统计设置" })).not.toBeInTheDocument();
  });

  it("ignores malformed IDs", () => {
    const { container } = renderAnalytics({ gaId: "G-1');alert(1);//", clarityId: "<script>" });
    expect(container).toBeEmptyDOMElement();
  });
});
