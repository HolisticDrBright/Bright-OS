# Sales

Open **Sales** or use the local dashboard route `/#sales`. The Executive reliability panel links here. **Review inbox & deals** opens the existing Pipeline editor. Sales has no sending, enrollment, CRM editing, DNS editing or payment actions. Refresh records reloads the latest checks. It never initiates external actions.

## Deployment

1. Apply `supabase/migrations/20261215000300_sales.sql` once after the outreach and control migrations. The checks table is append-only for the service role. Row-level security and revocations restrict direct access. Both read views use invoker permissions. The operator session is required for the private, uncached Sales route.
2. Build and start Bright OS as usual. The Windows Sales launcher starts one separate sales collector. Leave its console open. There is no need for a second vault watcher. For a manual source install use `npm run sales:sync` in a separate process with the existing server configuration. Only run one sales collector. A single pass is available with `npm run sales:sync -- --once`. It writes operational snapshots, so use a test database for a dry run.
3. The collector uses the existing Supabase server configuration, absolute `OBSIDIAN_VAULT_PATH` pointing to Work or its parent, and `INSTANTLYAI_API` or `INSTANTLY_API_KEY`. Set `BRIGHT_SALES_DOMAINS` to the four comma-separated sending domains and `BRIGHT_SALES_HOLD_LIST_ID` to the dedicated review list UUID. The Windows launcher supplies these last two values. Keep all settings local. Required Instantly permissions are campaign list and analytics reads, account list reads and lead list reads. The provider uses POST for its read-only filtered lead listing. All other calls are GET. There is no enrichment, verification, sending or language model call.
4. Open **System health** after launch. Confirm a new success per source, compare all nine entries with Instantly and check the next poll around 30 minutes later. Check the separate inbox monitor and a fresh relay heartbeat. A single initial snapshot cannot prove unattended operation. Only the separate research schedule performs research. A missing receipt cannot be inferred from a file change.
5. To roll back, close this launcher and open the prior release. Leave the history in place. Never run two watchers against the same vault.

## Interpretation

- The non-sending campaign stays visible and is excluded from totals. The private review list is a separate count. The configured campaigns are matched by fingerprints of their original IDs. Extra campaigns require mapping. An absent campaign, partial pagination, duplicate page, unknown field type or provider error keeps the prior successful reading with a visible warning. All-time counts are per campaign. A person in multiple campaigns can appear more than once.
- Instantly interest and booking fields are provider labels. Recorded human outcomes require operator verification in Pipeline. The inbox view aggregates all saved threads, including only eligible current categories for won value. Sellbird, Instantly, manual plans and collected revenue have separate totals. Never sum them. Confirm opt-outs in Unibox before acting.
- Use the company-level A/B results for confirmed positive rates. A missing denominator shows a dash. Review both completed cohorts plus seven days before considering a change. Draft volume, opens, warmup scores and silence cannot establish efficacy, delivery or intent.
- A missing check, failed read or unsupported schema requires investigation. Source checks older than 60 minutes, report data older than 24 hours and relay heartbeats older than five minutes are flagged. Empty ledgers are valid only in a recognized format. A zero means a count in the specified source. Check the underlying report before interpreting an old count.

## Local adapter

The collector reads only fixed files under `Work/BrightOS/Outreach`. It follows no commands from reports. It rejects linked paths, empty inputs, files over 4 MiB and unstable reads. Raw values, personal details, free text and individual keys are never serialized into shared checks. The dashboard uses timestamps for ancillary output files. Keep the upstream files in place.

- `Private/Research/Ranking.csv` takes precedence over `Ranking.csv`. The collector requires a score from 0 to 100. Division, explicit qualification and website issue columns are optional. Score bands are descriptive.
- `Private/Deals.json` and `Private/Results.json` accept arrays or arrays wrapped in deals, results, rows, records or items. A deal needs a unique key and recognized stage. The collector checks calendar follow-ups in Pacific time and counts entered amounts only on wins. It accepts only short business offer codes and fixed objection categories. Maps results require one row per company_key, test, arm and explicit contacted, positive, booked and won flags. Mixed or ambiguous records fail closed.
- `Sales.md` and `Offers.md` supply explicit numeric counts such as “Brands tracked | 12” or “Offer drafts | 8”. Missing or contradictory numbers stay unknown. Check the underlying private files for evidence and offer copy.
- `Data/Relay-status.json` requires an explicit ISO heartbeat with a timezone. Catch-up timestamps and file modification times never establish relay uptime. `Data/Stop-relay.flag` overrides a heartbeat. The dashboard never starts the relay. Mailbox status and minimum warmup score come directly from Instantly. Delivery and mail check files are listed for separate authentication review.
- The checks table contains separate timestamps for import and source observation. The latest view preserves earlier good values on failure. Previous snapshots can be used for audit. No retention or cleanup job is installed.

## Verification

Run `npm run typecheck`, `npm test` and `npm run build`. Exercise operator denial, a missing source, a malformed or duplicated row, partial upstream pagination, a stopped relay and fallback to prior successful readings. Confirm the existing opportunity, handoff and approval flows separately.
