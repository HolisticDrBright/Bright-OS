# Operations and shared monthly reporting

## Activation and recovery

1. Keep the existing server and vault intact. Test the branch against a disposable database and a separate sample vault. Do not run two watchers against the same vault.
2. Install the lockfile with `npm ci`. Run `npm run typecheck`, `npm test` and `npm run build`. Fonts are bundled locally. No external font request is required during a build.
3. Apply `supabase/migrations/20261215000100_operating_metrics.sql` once to the intended database during the approved release. It adds Tuesday scheduling and append-only totals. The previous app still works. Access is server-side only. Without this migration the local draft and CSV functions remain available.
4. Run the app and watcher from the same revision. Check **Executive**, **Automations**, **Business** and **Handoffs & Costs**. Confirm a saved month from a second signed-in session. A simultaneous stale save must fail. Reconcile the differences before saving a revised month.
5. Roll back by stopping the new watcher and app and restarting the previous version with its lockfile. Retain the new data and views. No existing schedule receipt or monthly snapshot needs deletion.

## Reporting boundaries

Each browser keeps a draft for each year. Existing 2027 drafts and 84-row exports retain their original structure. Each shared manual revision covers one selected month across seven sources. Save explicitly. Load the shared revision to copy it into the local draft. The Executive view uses only the committed monthly figures. Blank entries remain unknown. Gross and refunds are both needed for net collections. A vault export is a separate dated draft snapshot.

Open the import details on a source card for its allowed JSON fields. Each submission replaces that source's month-to-date snapshot for display, preserving earlier revisions. Use counts or USD amounts only, through the inclusive Pacific date. Never upload event lists, patient records, contact exports, credentials or free text. An earlier cutoff or reused revision is rejected. Compare matching windows before resolving a discrepancy.

- Jane and Practice Better accept aggregate visit and collection reports. Report held visits separately from cancellations and no-shows.
- GoHighLevel accepts aggregate funnel totals. The existing worker's most recent waitlist observation is shown separately with its timestamp when available. It cannot substitute for monthly leads.
- Affiliate reporting separates earned, pending, approved, reversed and paid USD. Avoid summing overlapping lifecycle states. Non-USD statements require separate reconciliation.
- Google reporting uses the existing server-side service account. Configure BRIGHT_GA4_PROPERTY with a numeric property ID and BRIGHT_GSC_SITE with the exact Search Console property. Use read access only. The refresh button requests all-channel GA4 totals and selected event counts through yesterday, or finalized property-level web search totals with a three-day lag. Each stops at the selected month end. GA4 must use Pacific time. Missing events remain unknown. A booking event alone cannot confirm a completed visit. The separate website scorecard reader accepts existing structured receipts and ignores narrative text.

## Optional folder import

Set BRIGHT_AGGREGATE_IMPORT=true only for a trusted, restricted aggregate folder. Leave it off for ordinary use. The watcher reads only directly named JSON files from `BrightOS/Aggregates` inside Work. Use `<source>-YYYY-MM.json` where source is jane, practice_better, ghl, affiliate, ga4 or gsc. Wrap the dashboard template in a payload key with the expected current revision. For a new source-month the revision is 0. For example, a synthetic `jane-2025-12.json` in a test vault could contain

```json
{"revision":0,"payload":{"source":"jane","through":"2025-12-31","metrics":{"held":3,"cancelled":0,"no_shows":null}}}
```

Imports never overwrite manual totals. The operator can compare source dates, origin, current revision and discrepancies. Inspect watcher output for rejected files. Disable the flag and restart to stop imports. No vendor account, data transfer, report export or scheduler is provisioned by this switch.

## Automation coverage

The scheduler inventory is a dated snapshot. Compare provider IDs, cadence, time zone, effective dates and enabled state again after changes. Keep historical rows for receipts. Provider-only schedules carry the policy prefix `Provider only` until an authorized receipt path exists. Cowork schedules remain separately reported. A recent scheduler launch cannot establish completion. An inbox that remains read-only requires checking the Cowork reply.

Combined jobs retain their legacy output keys. Research needs evidence and discovery, media uses growth, and the Friday closeout also expects review on the first Friday of each month. The inventory and receipt history remain separate. Subscription estimates and observed API costs have different reporting periods.

See [the handoff workflow](RELAY.md) for role boundaries and evidence requirements.
