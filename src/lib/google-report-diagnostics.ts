export type GoogleSource = "ga4" | "gsc";
export type GoogleFailure =
  "configuration" | "incomplete-day" | "token" | "permission" | "quota" | "request" |
  "provider-unavailable" | "incomplete-report" | "property-time-zone" | "missing-totals" |
  "invalid-report" | "persistence";
export class GoogleReadError extends Error {
  readonly reason: GoogleFailure;
  constructor(reason: GoogleFailure) { super(reason); this.name = "GoogleReadError"; this.reason = reason; }
}
export function statusReason(status: number): GoogleFailure {
  if (status === 401 || status === 403) return "permission";
  if (status === 429) return "quota";
  if (status >= 500) return "provider-unavailable";
  return "request";
}
export function googleReason(error: unknown): GoogleFailure {
  // Never print raw exceptions, provider response bodies, credentials or URLs.
  return error instanceof GoogleReadError ? error.reason : "invalid-report";
}
