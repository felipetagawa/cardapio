# Estação de impressão: decisões técnicas tomadas na implementação (30/11)

O Felipe delegou as decisões técnicas. Esta é a lista completa, na ordem em que foram tomadas, cada uma com o custo se estiver errada. Registro original em inglês.

- Ruling: no commits (system rule: commit only when user asks). Each approved task is staged with `git add -A`; review package = `git add -N . && git diff -U10` (unstaged = current task only) — cost if wrong: none, user can commit later.
- Ruling: user delegated technical decisions and asked to implement without waiting; plan review by user skipped — cost if wrong: rework visible in diff.
- Ruling (T5 concern 1): rule 4 (CANCELED slip) also requires stationConfigured — consistent with Review Focus 5 (no station → no auto jobs) — cost if wrong: a cancel slip not queued when no station exists (nothing could print it anyway).
- Ruling (T5 concern 2): "Já saiu" with no OPEN job creates a PRINTED record with the current snapshot (even if older non-open jobs exist) — paper now matches current version — cost if wrong: an extra PRINTED history row.
- Ruling (T5 concern 3, for T6): followUpAfterPrint returns the kind it created ("CHANGED" | "CANCELED" | null); T6 sets order.printedAt = now only when it did not create CHANGED — cost if wrong: card shows printed for an unprinted version.
- Ruling (T5 review): accept `print: null` added to 2 unit fixtures (forced by new required field, no logic change).
- Ruling (T5 review minor 2): fix the discard/claim race now (conditional update) — cheap, prevents overwriting a PRINTING job.
- Ruling (T6): station results are accepted regardless of job.stationId (single-station system; a re-paired board may report its journal) — cost if wrong: a removed station could close a job it held.
- Ruling (T6 concern 4): set order.printedAt on a printed result only when, after follow-up, no open NEW/CHANGED/COPY job remains for the order — cost if wrong: card shows 'Não impresso' slightly longer.
- Ruling (T6 concern 1): raw SQL binds dates as (${d}::timestamptz AT TIME ZONE 'UTC') because Prisma columns are timestamp without tz in UTC — accepted.
- Ruling (T6 review minor 1): heartbeat change-detection ignoring wifiRssi/uptimeS is accepted (otherwise HEARTBEAT_WRITE_MS is pointless).
- Ruling (T6 review): fix now — render failure → FAILED "não deu para montar o cupom" (DISCARDED only when orderId null/order missing), restore console mock, shared firmware-length constant, error classes in lib/printing/errors.ts; plus pending printedAt ruling (concern 4).
- Ruling (T8 concern 1): accept dismissible printer banner (reappears when problem text changes) and hiding it on /admin/impressora.
- Ruling (T8 concern 2): fix — add pairedAt (station.createdAt ISO) to PrinterStatus; "Estação conectada!" when pairedAt > code generation time and online.
- Ruling (T8 concern 3): fix — card footer must fit one row at 375px with station configured.
- Ruling (T8 review minor 1, plan-mandated 2nd poll): PrinterScreen uses useQueue().printer + refresh() (QueueProvider already polls /api/admin/queue every 3 s on every admin page) instead of its own poll — removes duplicated loop (Important #2) and halves requests; cost if wrong: none (same 3 s cadence).
- Ruling (T8 minor 3): test notice copy when station not connected: "Teste na fila. Sai quando a estação conectar."
- Ruling (T8 minor 4): keep an unexpired pairing code in sessionStorage; don't auto-request a new one on remount.
- Ruling: Task 9 (firmware, disjoint paths firmware/ scripts/firmware-manifest.mjs lib/printing/firmware.ts public/firmware/) runs in parallel with Task 8's fix round; review packages are path-limited (pkgp.sh) — cost if wrong: none, paths disjoint.
- Task 11: docs written (staged); backup Wi-Fi field confirmed in portal by grep; docs reviewed in final whole-branch review (Ruling: no separate task review for docs-only task — cost if wrong: doc typos caught at final review).
- Ruling: removed worktree .claude/launch.json from staging (dev-only file, accidentally staged).
- Ruling (final Important 2): merge with feat/local-dev (5 new commits: TX_OPTIONS, aparelhos) NOT done in the fix wave — it requires committing this branch, which needs the user's OK; do it at finish (keep TX_OPTIONS on old + 6 new transactions; keep both menu links). Cost if wrong: conflicts resolved later instead of now.
- Ruling (final Important 4): night polling vs Neon compute hours parked as a follow-up decision before pairing the board (no station = no polls, not a merge blocker); recommended approach: cache-backed closed polls (no DB hit) or longer closed interval + derived offline limits. Cost if wrong: Neon free compute exhausted once the board runs 24/7.
- Ruling (final minor 11): unreachable "Tampa aberta" copy left as is (harmless).
