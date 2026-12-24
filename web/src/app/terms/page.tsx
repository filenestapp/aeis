import { LegalPage, legalPageMetadata } from "@/lib/legal-page";

export const generateMetadata = () => legalPageMetadata("terms");

export default function Page() {
  return <LegalPage kind="terms" />;
}
