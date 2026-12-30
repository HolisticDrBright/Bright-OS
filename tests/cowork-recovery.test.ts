import { describe, it, expect } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { persistReceipt, type ReceiptContent } from "../src/watcher/cowork-persistence";
import { readReceiptFile } from "../src/watcher/cowork-recovery";

describe("Cowork exact-key recovery", () => {
  it("reads back both initial write and concurrent replay without overwriting", async () => {
    let stored: ReceiptContent | null = null;
    const receipt = { outcome: "completed", report: "synthetic" };
    let writes = 0;
    const insert = async () => {
      if (stored) return {error: {code: "23505"}};
      stored = receipt; writes++;
      return {error: null};
    };
    const read = async () => ({data: stored, error: null});
    expect((await Promise.all([persistReceipt(receipt, insert, read), persistReceipt(receipt, insert, read)])).sort())
      .toEqual(["already-present", "inserted"]);
    expect(writes).toBe(1);
    await expect(persistReceipt({ ...receipt, report: "different" }, insert, read)).rejects.toThrow("conflicting receipt");
    expect(stored).toEqual(receipt);
  });
  it("never claims success if readback is unavailable", async () => {
    const receipt = {outcome:"completed",report:"synthetic"};
    await expect(persistReceipt(receipt, async () => ({error:null}), async () => ({data:null,error:"unavailable"})))
      .rejects.toThrow("receipt readback");
    await expect(persistReceipt(receipt, async () => ({error:{code:"42501"}}), async () => ({data:receipt,error:null})))
      .rejects.toThrow("receipt insert");
  });
  it("reads only a stable regular receipt and rejects traversal and hard links", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "bright-recovery-"));
    const dir = path.join(root,"BrightOS","Agent Reports","Cowork");
    const name = "2026-01-02-1200 inbox-pm.md";
    try {
      await fs.mkdir(dir,{recursive:true});
      const target = path.join(dir,name);
      await fs.writeFile(target,"synthetic receipt");
      await fs.utimes(target, new Date(0), new Date(0));
      expect(await readReceiptFile(root,name)).toBe("synthetic receipt");
      await expect(readReceiptFile(root,"../"+name)).rejects.toThrow("format");
      await fs.link(target,path.join(dir,"2026-01-02-1201 inbox-pm.md"));
      await expect(readReceiptFile(root,name)).rejects.toThrow("not-regular-file");
    } finally { await fs.rm(root,{recursive:true,force:true}); }
  });
});
