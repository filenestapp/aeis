import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SchoolAutocomplete } from "./school-autocomplete";

const response = () => new Response(JSON.stringify({data:[
  {name:"Hwa Chong",slug:"hwa-chong-jc",level:"jc"},
  {name:"Hwa Chong Institution",slug:"hwa-chong-institution",level:"mixed"},
]}));

describe("SchoolAutocomplete", () => {
  it("does not open fetched suggestions without input focus", async () => {
    vi.stubGlobal("fetch",vi.fn().mockImplementation(async()=>response()));
    render(<SchoolAutocomplete id="school" value="Hwa Chong" placeholder="School" onChange={vi.fn()} onSelect={vi.fn()} />);
    await waitFor(()=>expect(fetch).toHaveBeenCalled());
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("filters target levels and supports keyboard selection of stable identity", async () => {
    vi.stubGlobal("fetch",vi.fn().mockImplementation(async()=>response()));
    const user=userEvent.setup();
    const select=vi.fn();
    render(<SchoolAutocomplete id="school" value="Hwa Chong" placeholder="School" allowedLevels={["secondary","mixed"]} onChange={vi.fn()} onSelect={select} />);
    const input=screen.getByRole("combobox");
    await user.click(input);
    await screen.findByRole("option",{name:/Hwa Chong Institution/});
    expect(screen.getAllByRole("option")).toHaveLength(1);
    await user.keyboard("{ArrowDown}{Enter}");
    expect(select).toHaveBeenCalledWith(expect.objectContaining({slug:"hwa-chong-institution"}));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
});
