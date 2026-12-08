import { it, expect } from "vitest";
import { renderNoteWriteback, parseTaskNote } from "../../src/watcher/sync";
import type { TaskRow } from "../../src/types/db";

it("exports the brief and preserves the edited vault body on later board updates", () => {
  const task = { id:"test", title:"Review", status:"backlog",
    frontmatter:{relay_from:"ChatGPT",relay_to:"Claude",relay_text:"Check commit 123"} } as unknown as TaskRow;
  const first = renderNoteWriteback(null,task,{});
  expect(parseTaskNote(first,"Tasks/Relay-test.md").frontmatter.relay_to).toBe("Claude");
  expect(first).toContain("Check commit 123");
  const next = renderNoteWriteback(first.replace("Check commit 123","Reviewed 123"),task,{});
  expect(next).toContain("Reviewed 123");
  expect(next).not.toContain("Check commit");
});
