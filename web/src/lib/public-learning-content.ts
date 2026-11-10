import type { Locale } from "./locale";
import { publicLearningContent as english } from "./public-learning-content.en-SG";
import { publicLearningContent as chinese } from "./public-learning-content.zh-SG";

export type PublicLearningContent = {
  breadcrumbHome: string;
  breadcrumbCurrent: string;
  eyebrow: string;
  title: string;
  description: string;
  startDiagnostic: string;
  viewPathways: string;
  publicStart: string;
  heroNoteTitle: string;
  heroNoteBody: string;
  sampleEyebrow: string;
  sampleTitle: string;
  sampleBody: string;
  sampleNote: string;
  startAfterSignIn: string;
  connectionEyebrow: string;
  connectionTitle: string;
  connectionBody: string;
  learningBlocks: readonly { title: string; body: string }[];
  boundaryEyebrow: string;
  boundaryTitle: string;
  boundaryBody: string;
  boundaryItems: readonly string[];
  conversionEyebrow: string;
  conversionTitle: string;
  conversionBody: string;
  createProfile: string;
  findSchools: string;
  faqEyebrow: string;
  faqTitle: string;
  faqs: readonly { question: string; answer: string }[];
};

export function getPublicLearningContent(locale: Locale): PublicLearningContent {
  return locale === "en-SG" ? english : chinese;
}
