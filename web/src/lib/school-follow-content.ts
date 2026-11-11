import type { Locale } from "./locale";

const zh = {
  follow: "关注并提醒",
  following: "已关注",
  unfollow: "取消关注",
  working: "处理中…",
  error: "暂时无法关注，请稍后再试",
  primaryHint: "P1 报名各阶段开始前 7 天和 1 天，邮件提醒你",
  otherHint: "关注后可在比较页一起查看",
  remindersOff: "邮件提醒已关闭，可在家庭设置里开启",
  listTitle: "我关注的学校",
  listDescription: "关注小学后，P1 报名各阶段开始前 7 天和 1 天会邮件提醒你。",
  listEmpty: "还没有关注学校。在学校页面点“关注并提醒”即可加入。",
  listSignIn: "登录后关注学校，报名节点前收到提醒",
  signIn: "登录",
  compareFollowed: "比较这几所",
};

const en: typeof zh = {
  follow: "Follow & remind me",
  following: "Following",
  unfollow: "Unfollow",
  working: "Working…",
  error: "Could not follow this school. Please try again.",
  primaryHint: "We email you 7 days and 1 day before each P1 registration phase opens",
  otherHint: "See followed schools together on the compare page",
  remindersOff: "Email reminders are off; turn them on in family settings",
  listTitle: "Schools you follow",
  listDescription: "For primary schools you follow, we email you 7 days and 1 day before each P1 registration phase opens.",
  listEmpty: "You do not follow any school yet. Use “Follow & remind me” on a school page.",
  listSignIn: "Sign in to follow schools and get reminders before key dates",
  signIn: "Sign in",
  compareFollowed: "Compare these",
};

export function getSchoolFollowContent(locale: Locale) {
  return locale === "en-SG" ? en : zh;
}
