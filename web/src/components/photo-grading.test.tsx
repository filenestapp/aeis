import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { PhotoGrading } from "./photo-grading";
import { getLearningToolsContent } from "@/lib/learning-tools-content";
const copy = getLearningToolsContent("zh-SG");
describe("PhotoGrading",()=>{
 it("uploads a photo and displays persisted provisional feedback",async()=>{
  const fetchMock=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:{id:"photo-1",createdAt:"2026-10-04T00:00:00Z",items:[{number:"1",question:"2 + 2",studentAnswer:"5",suggestedAnswer:"4",verdict:"incorrect",explanation:"Add two pairs",topic:"Addition",practice:"2 + 3"}]}}),{status:201}));vi.stubGlobal("fetch",fetchMock);
  const user=userEvent.setup();render(<PhotoGrading studentId="student-1"/>);
  await user.upload(screen.getByLabelText(copy.choose),new File(["image"],"work.png",{type:"image/png"}));
  await user.click(screen.getByRole("button",{name:copy.grade}));
  await waitFor(()=>expect(screen.getByText("Add two pairs")).toBeInTheDocument());
  expect(fetchMock.mock.calls[0][1].body).toBeInstanceOf(FormData);
  expect(screen.getByText(/2 \+ 3/)).toBeInTheDocument();
 });
 it("rejects oversized files before calling the provider",async()=>{
  const fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);const user=userEvent.setup();render(<PhotoGrading studentId="student-1"/>);
  await user.upload(screen.getByLabelText(copy.choose),new File([new Uint8Array(6*1024*1024+1)],"large.png",{type:"image/png"}));
  expect(screen.getByRole("alert")).toHaveTextContent(copy.invalid);expect(fetchMock).not.toHaveBeenCalled();
 });
});
