# Daily review in Bright OS

## Five-minute pass

1. Open **Executive**. Check the monitoring warning and the latest run evidence before interpreting counts. When coverage is stale or incomplete, open Unibox directly. The app reads stored campaign checks. A green check cannot tell whether a person read a reply.
2. Use **Approvals** for decisions and **Handoffs & Costs** for results. Inspect impact, evidence and acceptance criteria before deciding. Cancel leaves the decision alone. Discuss keeps it open. Linked workflows may act on approvals.
3. In **Pipeline**, verify opt-outs first. Treat classifier output as a hint. Check a possible positive reply in Unibox before recording a booking or win. Only Bright OS attribution changes. An automatic reply, decline, opt-out or ambiguous reply cannot be marked booked or won. A later change of category can exclude a prior win from attribution. Check the underlying thread before reconciling.
4. In **Knowledge**, search the topic, report path, PMID or DOI before commissioning anything. Use the latest dated evidence and look for contradictions. A report or a scheduler receipt alone is insufficient evidence of implementation. A linked follow-up opens an editable draft. Queue the handoff once, after verifying the owner and scope.
5. Open **Advisory** to review due work, missing estimates, missed targets and the forecast. The local review, search, forecast and prepared question use no model API. Running a new `/board` question from Command incurs model usage. An outcome can be logged with `/board outcome <meeting-id> <summary>`. Use only business-level information.

## What counts

- Sales research, confirmed attribution, manual opportunities and net collections have separate totals. Never add them. Enter an opportunity once. Give it a nonidentifying label, business, owner, next step and due date. The chosen business is a planning label. Check the actual brand on the handoff, especially for programs without their own brand record.
- Each open deal with a dollar value, expected close date and explicit probability contributes once to the chosen window. The 30, 60 and 90-day windows include today in Pacific time. Weighted value equals the sum of deal value times probability, rounded once to cents. A slider changes probabilities by percentage points with a 0–100% limit. The scenario is temporary. Excluded deals are counted separately. Won value is a manual record. Check actual net collections in **Business**.
- State an experiment's hypothesis, metric, baseline, target, stop rule and review date before running it. Include dated evidence, sample and measurement window with observed results. Lower targets work for metrics such as time spent. An observed change is descriptive. Review confounders before attributing an effect.
- Editing a record appends a revision. Title, kind, business and linked source stay fixed. A normalized title is reserved once per kind and business, and a source task can link to one record of each kind. Reopen by editing. A stale save requires checking the newest revision. History displays the last 50 revisions.
- Keep customer, patient and credential data out of all fields. Simple input checks cannot guarantee de-identification. Keep meeting notes and indexed operations folders restricted to sanitized business information.

## Coverage and access

A signed-in operator can search synchronized task and report records, completed decisions, run receipts, plan summaries, board meetings and recorded outcomes. Coverage limits are shown in Knowledge. Results use plain text and copyable source references. Review the source before acting. No external link or command is executed by indexing.

Local file coverage requires the server's existing `OBSIDIAN_VAULT_PATH` to point to Work or its parent. Knowledge reads the latest 25 date-prefixed Markdown files up to 64 KiB per folder from `BrightOS/Executive Briefings` and `BrightOS/Competitive Intelligence`. Links, subfolders and unsupported files are skipped. Pipeline checks only nonempty file timestamps for `Sales.md`, `Sales.html` and `Ranking.csv` under `BrightOS/Outreach`. That file index reads no contact export. A timestamp alone cannot establish that research was performed. The separate [Sales collector](SALES.md) reduces fixed local research and deal files to anonymous totals and checks source coverage.

## Release checklist

- Follow [operations](OPERATIONS.md) for the base branch, then apply `supabase/migrations/20261215000200_workflows.sql` once during an approved release. It adds an append-only planning table and a current-revision view. With the migration absent, shared planning is explicitly unavailable. No scheduled job is created.
- Run `npm ci`, `npm run typecheck`, `npm test` and `npm run build`. Test with a separate vault and disposable data before production. Start the app and one matching watcher. Confirm the campaign-to-division mapping against the configured IDs. The routing correction is prospective. Prior stored threads are unchanged.
- Open two signed-in windows. Create one synthetic qualified deal and edit it from each window. The stale edit must be rejected. Check the forecast, history, declined-reply restrictions and approval cancel/confirm behavior using synthetic records.
- Verify a test handoff is written to the intended vault, acknowledged by the correct recipient, returned with evidence and independently reviewed. See [relay instructions](RELAY.md). A read-only Cowork schedule cannot write receipts. Check a real scheduled session separately before relying on it.
- To roll back, restart the prior app and watcher. Leave the new table and view intact for recovery. Never run two watchers against the same vault.
