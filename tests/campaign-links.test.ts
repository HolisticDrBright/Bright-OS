import { describe, expect, it } from "vitest";
import { campaignLink } from "../src/lib/performance/campaign-links";

describe("campaign links", () => {
  it("uses distinct campaign attribution and fixed public destinations", () => {
    const url = new URL(campaignLink("digital", 0, "instagram", "reel", "2026-12-16", 7)!);
    expect(url.origin).toBe("https://brightdigitalsolutions.ai");
    expect(url.searchParams.get("utm_id")).toBe("bo-digital-20261216-007");
    expect(url.searchParams.get("utm_campaign")).toBe(url.searchParams.get("utm_id"));
    expect(url.searchParams.get("utm_source")).toBe("instagram");
    expect(url.searchParams.get("utm_medium")).toBe("social");
    expect(url.searchParams.get("utm_content")).toBe("reel");
    expect(campaignLink("longevity", 1, "email", "email", "2026-12-16", 1)).toContain("/desktop?");
  });
  it("rejects unsupported destinations, personal free text and invalid dates", () => {
    for (const args of [
      ["constructor", 0, "instagram", "reel", "2026-12-16", 1],
      ["clinic", 1, "instagram", "reel", "2026-12-16", 1],
      ["clinic", 0, "unknown", "reel", "2026-12-16", 1],
      ["clinic", 0, "email", "arbitrary", "2026-12-16", 1],
      ["clinic", 0, "email", "email", "2026-02-30", 1],
      ["clinic", 0, "email", "email", "2026-12-16", 1000],
      ["clinic", 0, "email", "email", "2026-12-16", 1.5],
    ] as const) expect(campaignLink(args[0], args[1], args[2], args[3], args[4], args[5])).toBeNull();
  });
});
