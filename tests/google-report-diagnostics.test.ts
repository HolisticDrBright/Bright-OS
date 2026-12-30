import { it, expect } from "vitest";
import { GoogleReadError, googleReason, statusReason } from "../src/lib/google-report-diagnostics";

it("classifies provider failures without exposing untrusted response data", () => {
  expect(statusReason(401)).toBe("permission");
  expect(statusReason(403)).toBe("permission");
  expect(statusReason(429)).toBe("quota");
  expect(statusReason(503)).toBe("provider-unavailable");
  expect(statusReason(400)).toBe("request");
  expect(googleReason(new GoogleReadError("property-time-zone"))).toBe("property-time-zone");
  expect(googleReason(new Error("synthetic secret-like message"))).toBe("invalid-report");
});
