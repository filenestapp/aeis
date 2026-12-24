import { LegalPage, legalPageMetadata } from "@/lib/legal-page";

export const generateMetadata = () => legalPageMetadata("privacy");

export default function Page() {
  return <LegalPage kind="privacy" />;
}
