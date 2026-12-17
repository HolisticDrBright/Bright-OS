# Performance and operating checks

The Performance tab extends Executive, Sales, Pipeline, Business, Automations and Handoffs. It uses the same operator sign-in, four-person roster and approval process. The only background writes from this module are numeric indicators and operational checks. A handoff button opens an editable draft. It takes another explicit action to queue a task.

## Activation

1. Use the same revision for the web app and performance worker. The additive performance migration depends on the existing operating, planning, sales and outreach tables. Apply it once per database. On a test database verify the service role can append and read the new tables, while anonymous and signed-in client roles cannot query them directly.
2. Run the existing dashboard and a single vault watcher. Run npm run performance:watch alongside them, or use the performance launcher that starts the worker. For one check use npm run performance:watch -- --once. Keep the computer awake. Exiting the launcher stops the local checks.
3. Open Performance → Watchdog. Check for a recent timestamp and a second check after five minutes. A gap of more than twelve minutes is flagged. One check per five-minute slot is retained. A second process cannot record another receipt in the same slot.
4. Compare the inbox check, sales relay, expected briefing file, active schedules and handoff checks separately. Provider history may require manual verification. An old failure does not establish the outcome of a later run. A new morning brief must be dated and satisfy the existing file checks.
5. To roll back, stop the new worker and dashboard, then open the previous release. Preserve the reporting tables and existing vault.

## Sources

- Existing Sales measurements appear with their last check times. Instantly totals cover the mapped campaigns over their lifetimes and may count the same lead in several campaigns. Check replies in the original inbox. Existing Business aggregate feeds are read for their matching business and cutoff. The general GHL feed remains on Business because it has no division tag.
- The optional Google reader uses the clinic's existing read-only service account settings from Business. It attempts the previous Pacific day for all-channel GA4 and the day three days back for final Search Console totals. The property must use Pacific time. It leaves existing OpenSEO day readings intact. An absent event remains unknown. A historical gap requires a verified aggregate import.
- Optional B2B GHL reads require GHL_API_KEY and GHL_LOCATION_ID plus a unique nonclinical pipeline ID for each enabled division. Set BRIGHT_GHL_DIGITAL_PIPELINE, BRIGHT_GHL_CORPORATE_PIPELINE or BRIGHT_GHL_EXECUTIVE_PIPELINE locally. Leave unverified pipelines unset. Use a read-only token. The search requests one result per stage to validate the scope and get the total. The provider may return contact fields with that result. Only counts are retained. Never point this reader at clinical or mixed pipelines.
- Provider reads run at startup and about hourly. Off means no source of that type was configured. A provider error can indicate partial coverage. Verify the date and business of each reading before use. The Google and GHL statuses apply to configured sources only.
- Jane and Practice Better take aggregate figures. Keep visit outcomes distinct from booking events. Net collections require gross receipts and refunds for both systems through the same day. No appointment records are needed. Enter partner commissions separately from product revenue.

## Aggregate inputs

Use Performance → Inputs to enter a day, month-to-date total or monthly goal for the selected business. A blank means unknown. Enter a zero only if the source confirms it. Amounts use USD with at most two decimal places. A correction appends a full replacement reading, preserving the earlier revision. Load the latest revision and reconcile conflicting changes before retrying. A later cutoff cannot be replaced with an earlier one.

The local worker also reads two optional, fixed files under the connected Work folder. Only put aggregate exports in these locations. There is no general folder scan or execution of text from files.

- BrightOS/Aggregates/Performance.json accepts the same inputs as the form.
- BrightOS/Outreach/Data/BrightOS.json accepts Sellbird day and month readings for the three outreach divisions. The exporter must supply verified totals for the additional fields. Domain warmup and spam placement are separate measures.

Choose the feed and period in Inputs and expand the import example. Remove unknown fields and fill in confirmed numbers. The file requires a version of 1 and between 1 and 100 rows with distinct business, feed, period and day keys. Size is limited to 128 KiB. Links, unexpected fields, personal data fields and malformed rows are rejected. Revision 0 creates a new reading. Leave an unchanged file in place without appending duplicates. An operator revision cannot be overwritten by an automated source. Each reading is committed separately. Inspect the rejected count on the last checks and compare the saved dates before relying on any batch.

## Interpretation

- The scorecards show known readings first. Goals use lower limits for undesirable measures such as no-shows. Compare the displayed cutoff to the monthly goal before interpreting progress. Overlapping daily and monthly readings are counted once. The Trends view leaves missing periods blank. Distinct reach and active users are never summed. History covers about 18 months or 10,000 readings, whichever comes first.
- Use Pipeline to maintain the opportunity. In Performance → Leads confirm one first source and any assisting channels. An optional truncated thread reference can be checked against Pipeline. The thread selection is fixed at first save. A mismatched division, changed classification or closed thread requires review. A won opportunity, a GHL stage and a collected payment measure different things. Do not add them together.
- Forecasts use open opportunity values multiplied by their operator-entered probabilities. The scenario slider varies probabilities in percentage points and caps the range at 0–100%. The three horizons are cumulative from today. No actual payments are inferred.
- Team compares recorded manual time with actual review and rework estimates over the past 30 days. Negative savings remain visible. At least three ratings are needed to suggest a frequency change. AI subscription estimates are entered on the same browser in Handoffs & Costs. Metered API sessions are separate. No schedules are changed.
- Review watchdog alerts first and complete one real recipient acknowledgment, result and supervisor verification before relying on an automated exchange. Neither the worker nor a simulated test can attest to a real Cowork run.

## Marketing attribution and provider coverage

The Marketing view creates fixed public landing-page links with generic campaign IDs, source, medium and content parameters. Reuse the same number for related assets on a given day. These links do not publish or create a campaign. Test a link and verify its aggregate measurement before relying on attribution. Do not put identities, clinical details or individualized booking URLs in analytics parameters. Other brands require a verified public destination before extending the allowlist.

OpenSEO final daily Search Console readings and comparable all-channel GA4 readings may be imported for each correctly scoped property; a new property with no rows remains unknown. An Instagram follower count is a point-in-time stock, not a sum. Report shares, video views and distinct reach as defined by the provider. Store impressions, downloads, trial starts and paid activations are separate product measures, not subscriptions or collected revenue. Only enter app totals for a consistent defined scope; the software unit is a portfolio rollup, not an individual app. Keep merchant orders, approved commission and actual payouts separate. Use approved read-only aggregate sources, respect existing clinical privacy boundaries, and verify provider freshness before showing an outcome. No new connector is implicitly activated by this interface.
