import type { InvitationContent } from "./invitation-content";

export const invitationContent = {
  eyebrow: "FAMILY INVITATION",
  acceptTitle: "加入家庭学习空间",
  acceptBody: "接受后，你只能看到邀请中明确授权的学生资料和学习内容。",
  accept: "接受邀请",
  accepting: "正在接受…",
  acceptSuccess: "已加入家庭",
  openWorkspace: "进入家庭空间",
  loginToAccept: "登录后接受邀请",
  acceptExpired: "邀请链接已过期，请让家庭家长重新创建。",
  acceptUsed: "邀请链接已经使用或撤销。",
  acceptMismatch: "请使用收到邀请的邮箱登录。",
  acceptError: "暂时无法接受邀请，请稍后重试。",
} satisfies InvitationContent;
