# Private Campaign Studio (phases 15–24)
This stacks on the marketing attribution and performance branches; apply the existing reviewed dependencies in order. It does not launch campaigns or replace the existing Sales, Performance, Pipeline and Automation Control Center.

## Deliverables and gates
| Phase | Implementation | Required before operational use |
|---|---|---|
| 15 Campaign Studio | Human-only private studio, draft/review/approval and immutable revision history | Successful local UI test |
| 16 Brand workspaces | 19 campaign lanes, 4 retired registry entries hidden, 4 internal systems excluded | Confirm offer and destination for every lane |
| 17 Creative pipeline | Brief, copy, asset reference, creative approval, team handoff | Produce and review actual assets |
| 18 Product and store analytics | App/game conversion ladders, complete-period aggregate form | Verify store/app identity and events or approved exports |
| 19 Creator/affiliate | Candidate stages, agreement gates, draft generic referral codes, ledger | Verify public profiles, accepted terms and actual attribution callback |
| 20 Paid ads | Explicit approved planned budget, organic = zero, reporting fields | Authorize scoped read-only ad connections; separate launch approval |
| 21 Attribution | Generic UTM and referral links, matched cohorts, evidence and no-overlap restrictions | Verify each destination and event receipt |
| 22 Lifecycle | Channel-specific nurture sequences in brief, planned handoff to existing platforms | Consent and separately approved copy and delivery |
| 23 Testing | Reuse existing Pipeline experiments, separate variant campaign drafts | Confirm baseline, event, stop criterion and isolated test |
| 24 Economics | Net collections, campaign CAC/ROAS, contribution, affiliate commission ledger | Verified campaign-level aggregate data; don't sum overlap |

Migration 20261216175246 is additive. Database grants restrict latest view to the server service role and table to insert/select. Browser requires existing human operator, same-origin JSON POST, validation and optimistic revision checking. Missing/future/incomplete metrics are not silently zero. For privacy, use only public brand landing URLs, generic campaign or creator codes and aggregate measures. Never enter identifiable clinical data, booking identifiers, payment records, personal contact details, or credentials. No automatic payout, activation, ads execution, enrollment or publication endpoints exist.

## Attribution and measurement
Use one campaign per creative/channel/test; add one month-to-date reading per campaign and complete Pacific month, with the same cohort definitions and dated source. Unique company outreach is not message count; paid order is not checkout; completed consultation is not an appointment page view; waitlist registration is not activation or paid subscription. For prelaunch apps, registration is a provisional conversion and leave future stages unknown. Distinct-customer metrics are not sums of daily uniques. Never report mixed-source ROAS without verified attribution. Refunds, variable costs and spend must be available for contribution; no financial forecast is inferred. A generic ref parameter is not proof of observed attribution. Confirm the product implements a verified referral callback/export and terms before sharing and reconcile payment externally. No patient data.

## Roles
Codex verifies infrastructure, tracking, UI and tests. Cowork researches and prepares creative plans, not external messages. Alyssa reviews creator candidates, content calendar, links and aggregate counts. Dr. Bright is the sole approval authority. Four initial assignments were inserted privately on Dec 16 (acknowledgments not verified). Existing schedules keep their delivery and privacy restrictions. No new campaign is activated. No creator contact or payments. 

## December 16 engineering handoff

The Connections tab reads the authenticated Sales dashboard every minute while open. It shows the last successful Instantly totals, source timestamps and health separately from campaign conversion readings. The Portfolio tab flags the next missing step. Creator links require a single approved landing address in the same scope with destination and tracking confirmed.

The database contained 19 draft campaigns, 13 missing destinations and no campaign measurements. All 20 Petwell candidates had a proposed 25% rate and no signed terms recorded. Verify unique destination and final-event receipts before advancing any draft. Keep account-level totals separate from campaign results. Jane and Practice Better were imported through December 14. The automatic GHL and Google readers reported off. Verify location, pipeline and Google property scope in the worker environment. Sales research lacked explicit brand and competitor totals.

The local review reached 253 passing tests out of 256 across runs. Windows denied symlink fixture creation in the sales, performance and workflow tests. Rerun npm ci, npm run typecheck, npm test and npm run build on a runner with registry access and symlink support. Exercise authenticated edit, stale revision, conversion and referral workflows against an isolated test database before release. Keep the branch in review until verified.
