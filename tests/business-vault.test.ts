import { it, expect, vi, beforeEach } from "vitest";
import { POST } from "../src/app/api/business/vault/route";
import { emptyBook } from "../src/components/hud/business";
import { getHumanActor } from "@/lib/auth";
import { writeVaultDoc } from "@/lib/obsidian";

vi.mock("@/lib/auth", () => ({ getHumanActor: vi.fn() }));
vi.mock("@/lib/obsidian", () => ({ writeVaultDoc: vi.fn() }));

const rows = emptyBook().slice(0, 7);
rows[0][6] = "199";
rows[0][7] = "0";
const send = (month = "2027-01", values = rows) => POST(new Request("http://localhost/api/business/vault", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ month, rows: values }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getHumanActor).mockResolvedValue({ type: "human", email: "test@example.org" });
});

it("requires the operator and rejects paths and nonnumeric cells", async () => {
  vi.mocked(getHumanActor).mockResolvedValueOnce(null);
  expect((await send()).status).toBe(401);
  expect((await send("../outside")).status).toBe(400);
  const bad = structuredClone(rows);
  bad[0][1] = "private note";
  expect((await send("2027-01", bad)).status).toBe(400);
  expect(writeVaultDoc).not.toHaveBeenCalled();
});

it("saves distinct aggregate snapshots and reports an unconfigured vault", async () => {
  vi.mocked(writeVaultDoc).mockResolvedValueOnce(null).mockResolvedValue("ok");
  expect((await send()).status).toBe(503);
  const first = await (await send()).json();
  const second = await (await send()).json();
  expect(first.path).toMatch(/^Work\/BrightOS\/Business 2027\/Monthly\/2027-01 .*\.md$/);
  expect(first.path).not.toEqual(second.path);
  expect(writeVaultDoc).toHaveBeenCalledWith(first.path, expect.stringContaining("$199.00"));
});
