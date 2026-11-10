import type { NotFoundContent } from "./not-found-content";

export const notFoundContent = {
  title: "This page could not be found",
  body: "The page may have moved, or the school name may have changed.",
  action: "Return to school directory",
} satisfies NotFoundContent;
