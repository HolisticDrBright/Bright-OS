import fs from "node:fs/promises";
import path from "node:path";
import { receiptFilename } from "./cowork-diagnostics";

/** Only an existing stable regular receipt directly in the verified Cowork folder. */
export async function readReceiptFile(vault: string, file: string) {
  if (!receiptFilename.test(file)) throw Error("format");
  const root = await fs.realpath(vault);
  const relative = path.join("BrightOS", "Agent Reports", "Cowork");
  const dir = path.join(root, relative);
  if (path.relative(root, await fs.realpath(dir)) !== relative) throw Error("path");
  const full = path.join(dir, file);
  const stat = await fs.lstat(full);
  if (!stat.isFile() || stat.nlink !== 1 || (await fs.realpath(full)) !== full)
    throw Error("not-regular-file");
  if (stat.size < 1 || stat.size > 64000) throw Error("too-large");
  if (Date.now() - stat.mtimeMs < 2500) throw Error("not-stable");
  const fd = await fs.open(full, "r");
  try {
    const same = async () => {
      const s = await fd.stat();
      if (!s.isFile() || s.nlink !== 1 || s.dev !== stat.dev || s.ino !== stat.ino ||
          s.size !== stat.size || s.mtimeMs !== stat.mtimeMs) throw Error("not-stable");
    };
    await same();
    const buffer = Buffer.alloc(stat.size + 1);
    const { bytesRead } = await fd.read(buffer, 0, buffer.length, 0);
    if (bytesRead !== stat.size) throw Error("not-stable");
    await same();
    return buffer.toString("utf8", 0, bytesRead);
  } finally { await fd.close(); }
}
