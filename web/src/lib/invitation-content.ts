import type { Locale } from "./locale";
import { invitationContent as english } from "./invitation-content.en-SG";
import { invitationContent as chinese } from "./invitation-content.zh-SG";

export type InvitationContent = {
  eyebrow: string;
  acceptTitle: string;
  acceptBody: string;
  accept: string;
  accepting: string;
  acceptSuccess: string;
  openWorkspace: string;
  loginToAccept: string;
  acceptExpired: string;
  acceptUsed: string;
  acceptMismatch: string;
  acceptError: string;
};

export function getInvitationContent(locale: Locale): InvitationContent {
  return locale === "en-SG" ? english : chinese;
}
