import { describe, expect, it } from "vitest";
import { emptyBook, fromCSV, rollup, toCSV, totals } from "../src/components/hud/business";

describe("2027 business dashboard", () => {
  it("keeps missing data distinct from zero and reconciles attendance", () => {
    const rows = emptyBook();
    expect(rollup(rows)).toEqual({ count: 0, net: null });
    rows[0] = ["9","4","2","1","1","0","100.10","0.05","5.10"];
    rows[1] = ["","0","0","0","0","","0","0",""];
    expect(totals(rows[0])).toEqual({ attendance: 0.5, gap: 0, net: 10005, afterCosts: 9495 });
    expect(totals(rows[1]).attendance).toBeNull();
    expect(rollup(rows)).toEqual({ count: 2, net: 10005 });
    rows[0][3] = "0";
    expect(totals(rows[0]).gap).toBe(1);
  });
  it("round trips all months including a Windows CSV with BOM", () => {
    const rows = emptyBook();
    rows[83][6] = "25.49";
    const csv = toCSV(rows);
    expect(fromCSV("\uFEFF" + csv.replaceAll("\n","\r\n") + "\r\n")).toEqual(rows);
    for (const bad of ["-10","=2+2","1.123","Infinity","1e3"]) {
      expect(() => fromCSV(csv.replace("25.49",bad))).toThrow();
    }
    expect(() => fromCSV(csv.replace("Clinic • Virtual","Clinic • In person"))).toThrow();
    expect(() => fromCSV(csv.split("\n").slice(1).join("\n"))).toThrow();
  });
});
