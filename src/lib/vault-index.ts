import fs from "node:fs/promises";
import path from "node:path";
import type { Archive } from "./knowledge";

// Direct children in explicit operations folders only. No caller-controlled paths.
export async function vaultIndex(root = process.env.OBSIDIAN_VAULT_PATH): Promise<Archive> {
  const result: Archive = { notes: [], warnings: [], sales: [] };
  const missing = () => {
    result.warnings.push("Local Work vault unavailable.");
    return result;
  };
  if (!root || !path.isAbsolute(root)) return missing();
  const base = await fs.realpath(root).catch(() => null);
  if (!base) return missing();
  const work = path.basename(path.resolve(root)).toLowerCase() === "work" ? "" : "Work";
  const folder = path.join(base, work, "BrightOS");
  async function regular(file: string) {
    const stat = await fs.lstat(file);
    if (
      !stat.isFile() ||
      !stat.size ||
      stat.nlink !== 1 ||
      path.relative(file, await fs.realpath(file)) !== ""
    )
      throw Error();
    return stat;
  }
  if (path.relative(folder, await fs.realpath(folder).catch(() => "")) !== "") return missing();
  for (const name of ["Executive Briefings", "Competitive Intelligence"]) {
    const dir = path.join(folder, name);
    try {
      if (path.relative(dir, await fs.realpath(dir)) !== "") throw Error();
      const names = (await fs.readdir(dir))
        .filter((n) => /^\d{4}-\d\d-\d\d[^\r\n]*\.md$/i.test(n))
        .sort()
        .reverse();
      if (names.length > 25) result.warnings.push(name + " limited to 25 dated files.");
      for (const file of names.slice(0, 25)) {
        try {
          const full = path.join(dir, file);
          const stat = await regular(full);
          if (stat.size > 65536) throw Error();
          const body = await fs.readFile(full, "utf8");
          result.notes.push({
            title: file.slice(0, -3),
            kind: name,
            body,
            path: ["BrightOS", name, file].join("/"),
            at: stat.mtime.toISOString(),
            status: "Vault note",
            owner: "Cowork",
          });
        } catch {
          result.warnings.push(name + " · skipped an unreadable or unsupported file.");
        }
      }
    } catch {
      result.warnings.push(name + " folder unavailable.");
    }
  }
  // Never read or return contact files. Only expose times of nonempty files.
  for (const name of ["Sales.md", "Sales.html", "Ranking.csv"]) {
    const stat = await regular(path.join(folder, "Outreach", name)).catch(() => null);
    result.sales.push({ name, at: stat?.mtime.toISOString() ?? null });
  }
  return result;
}
