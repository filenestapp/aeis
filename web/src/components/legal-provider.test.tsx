import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Footer } from "@/components/footer";
import { LegalDocument } from "@/components/legal-document";
import { LegalAccountNotice, LegalPolicyProvider, LegalProfileConsent } from "@/components/legal-provider";
import { legalFactKeys, type LegalFacts } from "@/lib/legal-facts";
import { LEGAL_DOCUMENT_VERSION } from "@/lib/legal-policy";

vi.mock("next/navigation", () => ({ usePathname: () => "/zh-SG" }));

const published = { published: true, policyVersion: LEGAL_DOCUMENT_VERSION };

function Surfaces() {
  return <><Footer /><LegalAccountNotice fallback="原有注册说明" /><p data-testid="consent"><LegalProfileConsent fallback="原有同意文字" /></p></>;
}

describe("legal links", () => {
  it("stay hidden, with the earlier consent wording, until published", () => {
    render(<Surfaces />);
    expect(screen.queryByRole("link", { name: "隐私政策" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "服务条款" })).not.toBeInTheDocument();
    expect(screen.getByTestId("consent")).toHaveTextContent("原有同意文字");
    expect(screen.getByText("原有注册说明")).toBeInTheDocument();
  });

  it("appear in the footer, account notice and profile consent once published", () => {
    render(<LegalPolicyProvider policy={published}><Surfaces /></LegalPolicyProvider>);
    const privacy = screen.getAllByRole("link", { name: "隐私政策" });
    expect(privacy).toHaveLength(3);
    for (const link of privacy) expect(link).toHaveAttribute("href", expect.stringMatching(/\/privacy$/));
    expect(screen.getAllByRole("link", { name: "服务条款" })).toHaveLength(3);
    expect(screen.getByTestId("consent")).toHaveTextContent("我是该学生的父母或法定监护人");
    expect(screen.queryByText("原有注册说明")).not.toBeInTheDocument();
  });
});

describe("LegalDocument", () => {
  it("marks unconfirmed facts in the draft", () => {
    const { container } = render(<LegalDocument kind="privacy" locale="en-SG" draft />);
    expect(screen.getByRole("note")).toHaveTextContent("Draft, not published");
    expect(container.querySelectorAll("mark").length).toBeGreaterThan(0);
    expect(container).not.toHaveTextContent("{{");
  });

  it("shows confirmed facts and the version without draft marks", () => {
    const facts = Object.fromEntries(legalFactKeys.map((key) => [key, { "zh-SG": `值-${key}`, "en-SG": `value-${key}` }])) as LegalFacts;
    const { container } = render(<LegalDocument kind="terms" locale="en-SG" draft={false} facts={facts} />);
    expect(container.querySelector("mark")).toBeNull();
    expect(container).toHaveTextContent("operated by value-operator");
    expect(container).toHaveTextContent(LEGAL_DOCUMENT_VERSION);
  });
});
