import type { InvitationContent } from "./invitation-content";

export const invitationContent = {
  eyebrow: "FAMILY INVITATION",
  acceptTitle: "Join the family learning space",
  acceptBody: "After accepting, you can see only the student information and learning content explicitly authorised in this invitation.",
  accept: "Accept invitation",
  accepting: "Accepting invitation…",
  acceptSuccess: "You joined the family",
  openWorkspace: "Open family space",
  loginToAccept: "Sign in to accept the invitation",
  acceptExpired: "This invitation has expired. Ask the family administrator to create a new one.",
  acceptUsed: "This invitation has already been used or revoked.",
  acceptMismatch: "Sign in with the email address that received the invitation.",
  acceptError: "The invitation could not be accepted. Try again later.",
} satisfies InvitationContent;
