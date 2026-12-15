import { describe, expect, it } from "vitest";
import { GROWTH_PREFIX, parseGrowthReport, chooseGrowthSnapshot } from "../src/lib/website-growth";
const sample = {start:"2026-01-01",end:"2026-01-28",source:"manual",sessions:10,organicSessions:5,organicEngagementPct:40,gscClicks:2,gscImpressions:100,gscAveragePosition:4,appointmentViews:3,contactEvents:0,bookingClicks:1,gbpSessions:null,aiSessions:0,confirmedBookings:null,employerInquiries:null,affiliateConversions:null,organicKeywords:15,mapsKeywords:7,aiPrompts:10,mapsCompletedKeywords:0,mapsBaselineCenter:12,mapsBaselineFound:1,publishedPosts:3,scheduledPosts:27,refreshedPosts:null};
const receipt = (x: unknown) => GROWTH_PREFIX + JSON.stringify(x);
describe("website growth receipts", () => {
 it("keeps unknown business conversions null", () => { expect(parseGrowthReport(receipt(sample))?.confirmedBookings).toBeNull(); });
 it("rejects arbitrary or extraneous data", () => {
  expect(parseGrowthReport("raw report")).toBeNull();
  expect(parseGrowthReport(receipt({...sample, patient:"not permitted"}))).toBeNull();
  expect(parseGrowthReport(receipt({...sample,organicEngagementPct:110}))).toBeNull();
 });
 it("selects the latest valid receipt, not a malformed later row", () => {
  expect(chooseGrowthSnapshot([{ran_at:"2026-01-30T00:00:00Z",report:receipt(sample)},{ran_at:"2026-01-31T00:00:00Z",report:"invalid"}])?.ranAt).toBe("2026-01-30T00:00:00Z");
 });
});
