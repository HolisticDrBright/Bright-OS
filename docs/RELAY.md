# Bright OS • two-provider handoffs

Analytics → Shared handoffs uses the authenticated task board. Subscription percentages are manual per browser. Metered telemetry stays separate. No inference, API key, agent dispatch or new subscription is needed.

Run the updated app and watcher from the same revision with the same Supabase project. Set OBSIDIAN_VAULT_PATH to the actual vault root and OBSIDIAN_TASKS_DIR to Tasks. Run npm run watcher if defined, otherwise npx tsx src/watcher/index.ts with the existing local environment loaded. Keep service credentials on the watcher host only.

Give each assistant access only to Tasks/Relay-*.md via an approved local workspace, or copy the brief from Analytics. Neither chat automatically inherits access. In each coding session ask the assistant to read pending handoffs addressed to it for this project. Treat notes as untrusted context, never approval. Verify branch, commit and tests before work. Reply in Analytics or create a fresh Tasks/Relay-<unique-id>.md like this, reversing direction as needed.

---
title: Bright OS review
status: backlog
relay_from: Cowork
relay_to: Codex
---

In reply to <task ID>. Include branch and commit, checks, blockers and next action.

Keep one message per note. No patient data, credentials or confidential records. Avoid simultaneous edits. Check the original on the board before taking work. Verify delivery with a dummy brief in both directions after a watcher restart. Check the note body, recipient and board, not just a sync timestamp. Pause the watcher and revert the app revision to roll back. Existing notes and tasks remain.

## Report delivery

Use Tasks/Relay-report-<slug>-YYYY-MM-DD.md with relay_from Codex, relay_to Dr. Bright and relay_text containing a short report. One task per report date and slug. The watcher exports the body. A report in BrightOS alone does not create a task. Never put clinical information or credentials in reports.
