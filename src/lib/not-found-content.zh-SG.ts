import type { NotFoundContent } from "./not-found-content";

export const notFoundContent = {
  title: "没有找到这个页面",
  body: "页面可能已移动，或学校名称发生了变化。",
  action: "返回学校资料库",
} satisfies NotFoundContent;
