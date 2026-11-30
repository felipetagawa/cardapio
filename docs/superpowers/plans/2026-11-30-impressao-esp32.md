# Impressão automática pela estação ESP32 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Print every order's cupom automatically through an ESP32-S3 station that polls the Cardapio server, with a persistent server-side print queue, printer-confirmed prints, an iPhone setup screen, auto-reconnect and OTA — everything buildable and testable before the board arrives.

**Architecture:** The server owns the queue (`PrintJob`), renders ESC/POS bytes (cp850, 32 columns, ending in `GS r 1`) and exposes a token-authenticated station API (`/api/station/pair`, `/api/station/poll`). Order service functions call one hook, `syncPrintJobs`, inside their existing transactions. The panel reads printer state from the queue poll it already does. The firmware is a dumb pipe: poll → print over BLE → wait for the printer's `GS r 1` reply → report.

**Tech Stack:** Next.js 13.5 app router, React 18, Prisma 5.22 + Postgres, Tailwind, vitest. Firmware: Arduino-ESP32 3.x core, NimBLE-Arduino 2.x, ArduinoJson 7.x, built with arduino-cli. Mac test tool: Swift (CoreBluetooth).

**Spec:** `docs/superpowers/specs/2026-11-30-impressao-esp32-design.md`. Printer facts: `docs/superpowers/notes/2026-11-impressora.md`.

## Global Constraints

- **Workspace:** work only in `/Users/felipeokamoto/Developer/Repositorios/cardapio/cardapio/.claude/worktrees/impressao-esp32`. Another session is editing the main checkout; never touch files outside this worktree.
- **Commits:** do not commit. Leave changes in the working tree. The controller stages each approved task with `git add -A`.
- **Shared dev database:** never run `prisma migrate dev`, `prisma db push` or `prisma migrate reset` against `DATABASE_URL`, because the other session uses that database.
  - Migrations are generated with `prisma migrate diff` against a shadow DB `postgresql://postgres:password@localhost:5432/cardapio_print_shadow`.
  - DB tests run with `TEST_DATABASE_URL=postgresql://postgres:password@localhost:5432/cardapio_print_test npm run test:db`.
- **Test commands:** unit tests `npx vitest run` (baseline 190 passing). DB tests: the command above (baseline 98 passing). Both must stay green.
- **Copy:** everything user-facing is in plain Brazilian Portuguese with no jargon. The user is a non-technical pastelaria owner.
- **Printer values (tested 30/11):**
  - Init `1B 40`, then `1C 2E` (`FS .`), then `1B 74 02` (cp850).
  - 32 columns normal, 16 big (`GS ! 0x11`).
  - Write service `E7810A71-73AE-499D-8C15-FAA9AEF0C3F2`, characteristic `BEF8D6C9-9C21-4C9E-B632-BD58C1009F9F`. Fallbacks: `18F0`/`2AF1`, and `49535343-FE7D-4AE5-8FA9-9FAFD205E455`/`49535343-8841-43F4-A8D4-ECBE34729BB3`.
  - Replies arrive on notify characteristic `2AF0` of service `18F0`.
  - Chunks of 100 bytes every 60 ms.
  - Real-time `DLE EOT 4` (`10 04 04`) answers `0x12` when paper is present. Paper end is `(b & 0x60) == 0x60` (Epson semantics; to be confirmed by the paper-out test).
  - `GS r 1` (`1D 72 01`) answers only after the preceding data has printed.
- **A print counts as PRINTED only** when the station reports `printed`, meaning the printer answered `GS r 1` and then `DLE EOT 4` showed paper present. Bytes sent without a reply → `CHECK`, never an automatic reprint.
- **No new dependencies** in the Next.js app. No paid services.
- **Existing behaviour must not change:** `Order.printedAt` and `QueueOrder.printed` keep their meaning ("the current version is on paper"). The `printed` and `reprint` actions keep setting and clearing `printedAt`. Existing tests must pass unmodified, except where a task explicitly says otherwise.
- **Constants live in `lib/printing/constants.ts`:**
  - `STATION_LEASE_MS = 90_000`
  - `CONFIRM_TIMEOUT_MS = 30_000`
  - `MAX_ATTEMPTS = 3`
  - `RETRY_DELAYS_MS = [10_000, 30_000]`
  - `PAIR_CODE_TTL_MS = 600_000`, `PAIR_MAX_FAILURES = 5`
  - `STATION_POLL_OPEN_MS = 3_000`
  - `STATION_POLL_CLOSED_MS = Number(process.env.STATION_POLL_CLOSED_MS) || 60_000`
  - `STATION_OFFLINE_OPEN_MS = 30_000`, `STATION_OFFLINE_CLOSED_MS = 300_000`
  - `HEARTBEAT_WRITE_MS = 15_000`
  - `CHUNK_SIZE = 100`, `CHUNK_DELAY_MS = 60`
  - `PRINTER_NAME = "MPT-II"`

## Review Focus

1. **A station re-sends the same result** (lost HTTP answer, then retry). It must be idempotent: one `printedAt` update, at most one follow-up job. Covered by a test in Task 6.
2. **An order is edited or cancelled while its job is PRINTING.** After `printed` arrives, exactly one CHANGED or CANCELED job is created. Covered by a test in Task 5.
3. **Two overlapping polls** (a station retry while the first request is still running). A PENDING job is claimed by exactly one of them. Covered by a test in Task 6.
4. **Customer text with emoji, curly quotes, NBSP, a 60-character word or a very long address.** The cupom wraps at 32 or 16 columns, never splits a byte sequence, and drops what cp850 can't print. Covered by tests in Tasks 2 and 3.
5. **No station paired yet**, which is the state until the board arrives. Creating, editing and cancelling orders must create no automatic jobs and show no printing noise on the cards. A manual "Imprimir" still queues a job and the UI says it is waiting for the station. Covered by tests in Tasks 5 and 8.

---

### Task 1: Schema and migration

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20261130200000_impressao_esp32/migration.sql`
- Modify: `tests/integration/db.ts`

**Interfaces:**
- Produces (Prisma):

```prisma
enum PrintJobKind { NEW CHANGED COPY CANCELED TEST }
enum PrintJobStatus { PENDING PRINTING PRINTED CHECK FAILED DISCARDED }

model PrintJob {
  id          Int            @id @default(autoincrement())
  createdAt   DateTime       @default(now())
  updatedAt   DateTime       @updatedAt
  orderId     Int?
  order       Order?         @relation(fields: [orderId], references: [id], onDelete: Cascade)
  openOrderId Int?           @unique // = orderId while PENDING|PRINTING|CHECK|FAILED; null otherwise (one open job per order, enforced by the DB)
  businessDay String
  kind        PrintJobKind
  manual      Boolean        @default(false)
  status      PrintJobStatus @default(PENDING)
  attempts    Int            @default(0)
  notBefore   DateTime       @default(now())
  stationId   String?
  claimedAt   DateTime?
  leaseUntil  DateTime?
  doneAt      DateTime?
  reason      String?
  snapshot    Json?          // OrderSnapshot sent to paper, set at claim
  @@index([status, notBefore])
  @@index([orderId])
}

model PrintStation {
  id               String    @id @default(cuid())
  tokenHash        String    @unique
  createdAt        DateTime  @default(now())
  lastSeenAt       DateTime?
  firmware         String?
  wifiRssi         Int?
  uptimeS          Int?
  printerConnected Boolean   @default(false)
  printerState     String?   // "ok" | "paper_out" | "cover_open" | "off"
  lastError        String?
}
```

  - `Order` gains `printJobs PrintJob[]`.
  - `StoreSetting` gains `autoPrint Boolean @default(true)`, `stationCodeHash String?`, `stationCodeExpiresAt DateTime?` and `stationCodeFailures Int @default(0)`.
- Produces (tests): `resetPrinting(): Promise<void>` in `tests/integration/db.ts`, which deletes all PrintJob and PrintStation rows. `resetOrders()` calls `prisma.printJob.deleteMany()` first.

- [ ] **Step 1:** Edit `prisma/schema.prisma` as above.
- [ ] **Step 2:** Generate the migration SQL without touching the shared DB.
  - Run `createdb -h localhost -U postgres cardapio_print_shadow 2>/dev/null; npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url postgresql://postgres:password@localhost:5432/cardapio_print_shadow --script > prisma/migrations/20261130200000_impressao_esp32/migration.sql` (create the folder first; `PGPASSWORD=password` for createdb).
  - Expected: the SQL creates two enums, two tables, the unique index on `openOrderId`, adds the 4 StoreSetting columns, and nothing else.
- [ ] **Step 3:** Run `npx prisma generate`, then `npx vitest run` and the DB tests.
  - Expected: 190 and 98 passing.

### Task 2: Text and ESC/POS encoder (pure)

**Files:**
- Create: `lib/printing/constants.ts` (all constants from Global Constraints)
- Create: `lib/printing/text.ts`
- Create: `lib/printing/escpos.ts`
- Test: `tests/unit/printingText.test.ts`, `tests/unit/escpos.test.ts`

**Interfaces:**
- Produces:
  - `COLS = 32`, `BIG_COLS = 16` (in `text.ts`).
  - `sanitize(text: string): string`:
    - NFC-normalizes;
    - NBSP and other Unicode spaces → `" "`; `“”„` → `"`; `‘’‚` → `'`; `–—` → `-`; `…` → `...`;
    - removes every character that `encodeCp850` cannot represent, after first trying to drop diacritics through NFD (`ŝ` → `s`);
    - collapses runs of spaces; trims.
  - `wrap(text: string, width: number): string[]`: wraps on spaces without splitting words; a word longer than `width` is hard-split; an empty input gives `[""]`.
  - `encodeCp850(text: string): number[]`:
    - ASCII 0x20–0x7E passes through;
    - characters in the cp850 high table map to 0x80–0xFF;
    - anything else becomes `?` (0x3F).
    - Generate the 128-entry high table from Python's `codecs` cp850 (`bytes(range(128,256)).decode('cp850')`) and paste it as a string constant; do not hand-type it.
  - `type ReceiptLine = { text: string; size?: "normal" | "big"; bold?: boolean; align?: "left" | "center" | "right" }`.
  - `renderEscPos(lines: ReceiptLine[], opts?: { feedLines?: number }): Uint8Array` (in `escpos.ts`):
    - Header: `1B 40 1C 2E 1B 74 02`.
    - For each logical line:
      - `1B 61 n` (0 left, 1 center, 2 right), `1B 45 n` (bold), `1D 21 n` (`0x11` big, `0x00` normal);
      - then, per wrapped physical line (width 32 or 16), `sanitize`d and cp850-encoded text plus `0A`.
    - Footer: `1B 61 00 1B 45 00 1D 21 00`, then `feedLines` (default 4) × `0A`, then `1D 72 01`.
  - `CONFIRM_COMMAND = [0x1d, 0x72, 0x01]`.
  - `toBase64(bytes: Uint8Array): string`.

- [ ] **Step 1: Write the failing tests**
  - `printingText.test.ts`:
    - `sanitize("R$ 12,50 “ok” – fim…")` → `'R$ 12,50 "ok" - fim...'`
    - `sanitize("Pastel 😋 de queijo")` → `"Pastel de queijo"`
    - `encodeCp850("ãÃçÇÉéêôõú")` → `[0xc6,0xc7,0x87,0x80,0x90,0x82,0x88,0x93,0xe4,0xa3]`
    - `encodeCp850("€")` → `[0x3f]`
    - `wrap("Rua Sete de Setembro, 1234 - Jardim America", 32)` → `["Rua Sete de Setembro, 1234 -", "Jardim America"]`
    - `wrap("x".repeat(40), 32)` → lengths `[32, 8]`
    - every line from `wrap` is ≤ width (property check over a few long strings)
  - `escpos.test.ts`:
    - `renderEscPos([{ text: "Oi" }])` starts with `[0x1b,0x40,0x1c,0x2e,0x1b,0x74,0x02]` and ends with `[0x0a,0x0a,0x0a,0x0a,0x1d,0x72,0x01]`
    - a `{ text: "#18", size: "big", bold: true, align: "center" }` line contains the sequence `1B 61 01 1B 45 01 1D 21 11` followed by `23 31 38 0A`
    - a big line of 20 letters is wrapped into 2 physical lines (16 + 4)
    - `renderEscPos([{ text: "Pão" }])` contains `[0x50, 0xc6, 0x6f, 0x0a]`
- [ ] **Step 2:** Run `npx vitest run tests/unit/printingText.test.ts tests/unit/escpos.test.ts`.
  - Expected: FAIL, because the modules don't exist yet.
- [ ] **Step 3:** Implement `lib/printing/constants.ts`, `lib/printing/text.ts` and `lib/printing/escpos.ts` per the interfaces above.
- [ ] **Step 4:** Run the same tests, then `npx vitest run`.
  - Expected: PASS; unit total 190 plus the new tests.

### Task 3: Cupom layout (pure)

**Files:**
- Create: `lib/printing/receipt.ts`
- Test: `tests/unit/receipt.test.ts`

**Interfaces:**
- Consumes: `ReceiptLine`, `COLS` (Task 2); `formatBRL`, `paymentLabel` (`lib/domain/format.ts`); `changeToBring` (`lib/domain/pricing.ts`); `TIME_ZONE` (`lib/config.ts`); `QueueOrder` (`lib/orders/types.ts`).
- Produces:
  - `type ReceiptKind = "NEW" | "CHANGED" | "COPY" | "CANCELED" | "TEST"`
  - `type ReceiptOrder = Pick<QueueOrder, "number" | "createdAt" | "customerName" | "pickup" | "address" | "neighborhood" | "note" | "paymentMethod" | "changeFor" | "paid" | "deliveryFee" | "total"> & { items: { name: string; quantity: number; extras: string[] }[] }`
  - `buildReceipt(order: ReceiptOrder, kind: Exclude<ReceiptKind, "TEST">, opts?: { changeSummary?: string | null }): ReceiptLine[]`
  - `buildTestReceipt(now: Date): ReceiptLine[]`

**Layout**, from the October design and the Task 14 addendum. `SEP = "-".repeat(32)`.

```
[CHANGED only]  ALTERADO (big, bold, center)
                JOGUE FORA O CUPOM ANTERIOR (bold, center)
                Mudou: <changeSummary> (left)      ← omitted when summary empty/null
                SEP
[COPY only]     2a VIA (big, bold, center)
JAPA PASTEL (bold, center)
#<number> (big, bold, center)
<dd/MM HH:mm of createdAt in TIME_ZONE> (center)
SEP
RETIRADA NO BALCAO (bold)  — when pickup; otherwise customerName (bold), omitted if null
<q>x <item name>          — one per item, in order
   + <extra>              — one per extra
Obs.: <note>              — when note
SEP
<address> - <neighborhood>   — when !pickup and address (neighborhood optional)
Entrega: R$ 5,00          — when !pickup and deliveryFee > 0; "Entrega: gratis" when !pickup and deliveryFee == 0
TOTAL: R$ 42,00 (bold)
<payment line>
```

**Payment line:**
- `PIX` → `"Pix - PAGO"` if paid, else `"Pix"`.
- `CARTAO` → `"Cartao - levar maquininha"`.
- `DINHEIRO` → `"Dinheiro - levar troco R$ 8,00"` when `changeToBring(total, changeFor)` > 0, else `"Dinheiro"`.
- null → `"Pagamento: a combinar"`.
- Use `paymentLabel` for the method word if it matches. Accented letters are fine, since cp850 prints them: write `"Cartão"` and `"RETIRADA NO BALCÃO"` and `"grátis"`; the ASCII forms above are only the visual sketch.

**CANCELED kind**, a short slip:
- `CANCELADO` (big, bold, center), `#<number>` (big, bold, center), customer or RETIRADA line, time line;
- `"Tire o cupom deste pedido da mesa."` (center).

**TEST** (`buildTestReceipt`), in this order:
- `JAPA PASTEL` (bold, center), `Teste de impressão` (center), `dd/MM/yyyy HH:mm` (center);
- `Pão Ação Coração É ô ç`, `R$ 1.234,56`;
- `#18` (big, bold, center);
- `12345678901234567890123456789012`;
- `"Se tudo saiu certo, a impressora está pronta."`

- [ ] **Step 1: Write the failing tests** (`receipt.test.ts`; fixed `createdAt` `"2026-10-27T22:42:00.000Z"` → `27/10 19:42`)
  - NEW delivery order with 2 items, one extra, note, DINHEIRO with change. The joined texts equal the expected list exactly, including `"2x Frango c/ Catupiry"`, `"   + Bacon"`, `"Obs.: sem cebola"`, `"Entrega: R$ 5,00"`, `"TOTAL: R$ 42,00"` and `"Dinheiro - levar troco R$ 8,00"`.
  - pickup order: has `"RETIRADA NO BALCÃO"` and no `"Entrega"` line.
  - CHANGED with summary `"+1 Calabresa, Endereço alterado"`:
    - the first three lines are `ALTERADO`, `JOGUE FORA O CUPOM ANTERIOR` and `"Mudou: +1 Calabresa, Endereço alterado"`;
    - the `ALTERADO` line has `size: "big"`.
  - CHANGED with `changeSummary: null`: no `"Mudou:"` line.
  - COPY: the first line is `2a VIA` (big).
  - CANCELED: contains `CANCELADO` and `#18`, and no items.
  - `buildTestReceipt`: contains the ruler line of exactly 32 characters, and `"R$ 1.234,56"`.
  - Review Focus 4: an order with an emoji note and a 70-character address renders through `renderEscPos` without throwing. No physical line between two `0A` bytes in the output is longer than 32 bytes.
- [ ] **Step 2:** Run `npx vitest run tests/unit/receipt.test.ts`.
  - Expected: FAIL.
- [ ] **Step 3:** Implement `lib/printing/receipt.ts`.
- [ ] **Step 4:** Run `npx vitest run`.
  - Expected: all pass.

### Task 4: Snapshot helper move

**Files:**
- Create: `lib/orders/snapshot.ts`
- Modify: `lib/orders/service.ts:89-107` (move `snapshotOfRow` and its helpers out; import them back)

**Interfaces:**
- Produces: `snapshotOfRow(o: OrderRow): OrderSnapshot` and `snapshotOfOrder(o: Pick<QueueOrder, "items" | "address" | "note">): OrderSnapshot`, both exported from `lib/orders/snapshot.ts`. `snapshotOfResolved` stays in service.ts.

- [ ] **Step 1:** Move the code and add `snapshotOfOrder`, whose lines are `{ name, quantity, extras }` from `QueueOrder.items`.
- [ ] **Step 2:** Run `npx vitest run` and the DB tests.
  - Expected: unchanged counts, all pass. This is a pure refactor.

### Task 5: Print-job rules hooked into the order service

**Files:**
- Create: `lib/printing/jobs.ts`
- Modify: `lib/orders/service.ts`: `createOrder`, `updateOrder`, `applyOrderAction`, `dispatchOrders`
- Modify: `lib/orders/queue.ts` (`orderInclude`, `toQueueOrder`), `lib/orders/types.ts` (`QueueOrder.print`)
- Test: `tests/integration/printJobs.test.ts`

**Interfaces:**
- Consumes:
  - Prisma models from Task 1;
  - `snapshotOfRow` and `snapshotOfOrder` (Task 4);
  - `Stage` (`lib/domain/stage.ts`);
  - `describeChanges` (`lib/domain/changes.ts`).
- Produces, in `lib/printing/jobs.ts`. Every function takes `tx: Prisma.TransactionClient`.
  - `type OrderPrintState = { id: number; stage: Stage; printedAt: Date | null; businessDay: string }`
  - `type PrintEvent = { reprint?: boolean; manual?: "print" | "confirm" }`
  - `syncPrintJobs(tx, before: OrderPrintState | null, after: OrderPrintState, event: PrintEvent, now: Date): Promise<void>`
  - `hasPaper(tx, orderId: number): Promise<boolean>`: true when a PRINTED job exists for the order with kind ≠ CANCELED.
  - `stationConfigured(tx): Promise<boolean>`: `printStation.count() > 0`.
  - `openJob(tx, orderId): Promise<PrintJob | null>`: by `openOrderId`.
  - `closeJob(tx, jobId: number, status: "PRINTED" | "DISCARDED", now: Date, reason?: string): Promise<void>`: sets `openOrderId: null` and `doneAt: now`.
  - `createJob(tx, args: { orderId: number | null; businessDay: string; kind: PrintJobKind; manual: boolean; now: Date }): Promise<PrintJob>`: sets `openOrderId = orderId`.
  - `followUpAfterPrint(tx, job: PrintJob, now: Date): Promise<void>`: used by Task 6.
    - Loads the order.
    - If the order is CANCELED and `job.kind !== "CANCELED"` and the stage before cancel had paper, it creates CANCELED. In practice: if the order is CANCELED and no CANCELED job exists yet, create one.
    - Otherwise, if the stage is QUEUED and `describeChanges(job.snapshot, snapshotOfRow(order)).reprint`, it creates CHANGED.
    - Never when an open job already exists.
- Produces in `QueueOrder`: `print: { status: "PENDING" | "PRINTING" | "PRINTED" | "CHECK" | "FAILED"; kind: "NEW" | "CHANGED" | "COPY" | "CANCELED" | "TEST"; manual: boolean; reason: string | null } | null`. It comes from the newest non-DISCARDED job (`orderInclude.printJobs: { where: { status: { not: "DISCARDED" } }, orderBy: { id: "desc" }, take: 1 }`).

**Rules of `syncPrintJobs`**, applied in this order. "Auto" means `manual: false`.
1. `event.manual === "confirm"` ("Já saiu"):
   - if an open job exists and it isn't PRINTING, it becomes PRINTED with `snapshot` = the current order snapshot;
   - if no job exists at all, a PRINTED `{kind: NEW, manual: true}` record is created with the snapshot.
   - The caller still sets `printedAt` as today.
2. `event.manual === "print"`:
   - an open CHECK or FAILED job resets to PENDING (`attempts 0`, `notBefore now`, `manual true`, `reason null`);
   - an open PENDING or PRINTING job is left alone;
   - with no open job, create `COPY` if `hasPaper`, else `NEW`, with `manual: true`.
   - This works even when no station is configured.
3. Stage became DRAFT, DELIVERED or PICKED_UP: discard every open job that isn't PRINTING (`reason "pedido encerrado"`).
4. Stage became CANCELED (`before.stage !== "CANCELED"`):
   - discard open non-PRINTING jobs;
   - if `before.stage` is QUEUED or READY, `hasPaper`, and no PRINTING job exists, create an auto `CANCELED` job.
5. Stage became READY or OUT from another stage: discard open **auto** jobs that are PENDING, CHECK or FAILED (`reason "pedido já pronto"`). Manual jobs stay.
6. Entered QUEUED (`before` is null or `before.stage === "DRAFT"`), `autoPrint`, `stationConfigured`, and no open job: create auto `NEW`.
7. `event.reprint` and `after.stage === "QUEUED"` and `hasPaper` and `stationConfigured`:
   - open PENDING job: `kind` COPY becomes CHANGED; NEW and CHANGED stay;
   - open PRINTING job: nothing (Task 6 follow-up handles it);
   - open CHECK or FAILED job: becomes PENDING CHANGED with `attempts 0`;
   - no open job: create auto `CHANGED`.

Read `autoPrint` from `StoreSetting` id 1, defaulting to `true` when the row is missing.

**Service wiring.** Keep every existing `printedAt` assignment as it is.
- `createOrder` → `syncPrintJobs(tx, null, after, {}, now)`.
- `updateOrder` → `syncPrintJobs(tx, before, after, { reprint: diff.reprint }, now)`.
- `applyOrderAction`:
  - `"reprint"` → `{ manual: "print" }`;
  - `"printed"` → `{ manual: "confirm" }`;
  - stage actions → `{}`.
- `dispatchOrders` → once per order.
- Call the hook after the order row is written, inside the same transaction.

- [ ] **Step 1: Write the failing tests** (`printJobs.test.ts`). Use `resetOrders`, `resetPrinting` and the `input()`/`pid()` helper style from `orderService.test.ts`. `withStation()` inserts one `PrintStation` with `tokenHash "x"`.
  - `sem estação pareada, pedido novo não cria trabalho` (Review Focus 5): `createOrder` → `print === null` and 0 jobs.
  - `sem estação, Imprimir cria trabalho manual esperando`: `applyOrderAction(id, "reprint")` → `print` matches `{ status: "PENDING", kind: "NEW", manual: true }`.
  - `com estação, pedido completo cria trabalho NEW esperando`.
  - `rascunho não imprime; ao completar, cria NEW`.
  - `com Imprimir sozinho desligado, pedido novo não cria trabalho`: set `storeSetting.autoPrint = false`.
  - `pedido impresso que ganha item cria ALTERADO`: mark the job PRINTED through `closeJob` with a snapshot → `updateOrder` adds an item → the open job has kind CHANGED, status PENDING.
  - `mudança com trabalho esperando não cria outro`: the job count stays 1 and the kind stays NEW.
  - `pronto descarta NEW esperando, mas mantém o manual`.
  - `cancelar pedido impresso cria CANCELADO; sem papel, só descarta`.
  - `entregue descarta trabalhos abertos`.
  - `Já saiu fecha CHECK como impresso`: set the job to CHECK manually → `applyOrderAction("printed")` → `print.status === "PRINTED"` and `printed === true`.
  - `Imprimir num FAILED volta para esperando com zero tentativas`.
  - `banco recusa dois trabalhos abertos para o mesmo pedido`: a raw `prisma.printJob.create` with the same `openOrderId` rejects with P2002.
  - Review Focus 2, `mudança durante a impressão é resolvida na confirmação`:
    - with a PRINTING job and its snapshot set, `updateOrder` adds an item → there is still exactly 1 job, PRINTING;
    - then `closeJob(PRINTED)` + `followUpAfterPrint` → exactly one new CHANGED PENDING job.
    - Same for cancel → one CANCELED job.
- [ ] **Step 2:** Run the DB tests (command in Global Constraints).
  - Expected: the new tests FAIL.
- [ ] **Step 3:** Implement `lib/printing/jobs.ts`, the service wiring, and `QueueOrder.print`.
- [ ] **Step 4:** Run the unit and DB suites.
  - Expected: all pass, including the 98 pre-existing DB tests unmodified.

### Task 6: Station service and station API

**Files:**
- Create: `lib/printing/station.ts`, `lib/printing/firmware.ts`
- Create: `app/api/station/pair/route.ts`, `app/api/station/poll/route.ts`
- Modify: `lib/http.ts` (map `PairingError` → 403 `{error: "Código inválido ou vencido"}`, `StationAuthError` → 401 `{error: "Estação não autorizada"}`)
- Test: `tests/integration/station.test.ts`, `tests/unit/protect.test.ts` (add a row: `/api/station/poll` POST is public at the middleware level)

**Interfaces:**
- Consumes:
  - from Tasks 2–5: `renderEscPos`, `toBase64`, `buildReceipt`, `buildTestReceipt`, `closeJob`, `followUpAfterPrint`, `createJob`;
  - `orderInclude`, `toQueueOrder` (queue.ts);
  - `describeChanges`;
  - `businessDay` (`lib/domain/businessDay.ts`);
  - `getStoreOpen` (service.ts).
- Produces (`lib/printing/firmware.ts`): `export const LATEST_FIRMWARE: { version: string; file: string; sha256: string; size: number } | null = null`. Task 9 overwrites this file.
- Produces (`lib/printing/station.ts`):
  - `class PairingError extends Error`, `class StationAuthError extends Error`
  - `hashToken(token: string): string`: SHA-256 hex via `node:crypto`.
  - `createPairingCode(now: Date): Promise<{ code: string; expiresAt: string }>`:
    - 6 digits from `crypto.randomInt(0, 1_000_000)`, zero-padded;
    - stores `hashDeviceCode(code, SESSION_SECRET)` (from `lib/auth/session.ts`) in StoreSetting, with expiry `now + PAIR_CODE_TTL_MS` and failures 0.
  - `pairStation(code: string, info: { firmware?: string }, now: Date): Promise<{ stationId: string; token: string }>`:
    - a wrong code increments failures, and at `PAIR_MAX_FAILURES` it clears the code; then throws `PairingError`. A missing or expired code throws `PairingError`.
    - On success: in one transaction, delete all stations, create a new one with `tokenHash = hashToken(token)`, and clear the code.
    - `token` is 32 random bytes in base64url.
  - `authenticateStation(authorization: string | null): Promise<PrintStation>`: a `Bearer <token>` header → lookup by `hashToken`; throws `StationAuthError`.
  - `type PollRequest = { firmware?: string; wifiRssi?: number; uptimeS?: number; printer: { connected: boolean; state?: "ok" | "paper_out" | "cover_open" | "off"; error?: string }; results?: { jobId: number; outcome: "printed" | "not_sent" | "uncertain" | "paper_out_after" | "error"; detail?: string }[]; wantJob: boolean }`
  - `parsePollRequest(body: unknown): PollRequest`: throws `ValidationError` on bad shape; at most 10 results.
  - `type PollResponse = { pollMs: number; job: { id: number; bytes: string } | null; config: { printerName: string; chunkSize: number; chunkDelayMs: number; confirmTimeoutMs: number }; firmware: { version: string; url: string; sha256: string; size: number } | null }`
  - `pollStation(station: PrintStation, req: PollRequest, origin: string, now: Date): Promise<PollResponse>`

**`pollStation` algorithm.** Each numbered part runs in its own `prisma.$transaction`.
1. **Results:** for each `{jobId, outcome}`, load the job `FOR UPDATE`.
   - `printed`:
     - from PRINTING, CHECK or DISCARDED: `closeJob(PRINTED)`, set `order.printedAt = now` when `orderId`, then `followUpAfterPrint`;
     - already PRINTED: no-op (Review Focus 1).
   - `not_sent`, from PRINTING: back to PENDING, with `stationId`, `claimedAt` and `leaseUntil` null, `reason = detail`, attempts unchanged, `notBefore now`.
   - `uncertain` or `paper_out_after`, from PRINTING: CHECK, with `reason` `"sem confirmação da impressora"` or `"papel acabou durante o cupom"`.
   - `error`, from PRINTING: `attempts + 1`.
     - If it reaches `MAX_ATTEMPTS`: FAILED, `reason = detail ?? "erro na impressora"`.
     - Else: PENDING with `notBefore = now + RETRY_DELAYS_MS[attempts - 1]`.
   - Any other combination is ignored.
2. **Housekeeping:**
   - PRINTING jobs with `leaseUntil < now` → CHECK, `reason "a estação não respondeu"`.
   - PENDING jobs whose `businessDay` ≠ `businessDay(now)` → `closeJob(DISCARDED, "dia anterior")`.
3. **Heartbeat:** update the station with `lastSeenAt` plus the reported fields only if `lastSeenAt` is null, older than `HEARTBEAT_WRITE_MS`, or a reported field changed.
4. **Claim**, if `req.wantJob`:

```sql
UPDATE "PrintJob" SET status='PRINTING', "stationId"=$1, "claimedAt"=$2, "leaseUntil"=$3, "updatedAt"=$2
WHERE id = (SELECT id FROM "PrintJob" WHERE status='PENDING' AND "notBefore" <= $2
            ORDER BY (kind='TEST') DESC, id ASC LIMIT 1 FOR UPDATE SKIP LOCKED)
RETURNING id
```

   - Then load the job and its order (`orderInclude`) and build bytes:
     - TEST → `buildTestReceipt(now)`;
     - CANCELED → `buildReceipt(o, "CANCELED")`;
     - CHANGED → `changeSummary = describeChanges(lastPrintedSnapshot, snapshotOfRow(row)).summary`, where `lastPrintedSnapshot` is the newest PRINTED job's snapshot for that order, falling back to `o.lastChange?.summary`;
     - others → by kind.
   - Store `snapshot = snapshotOfRow(row)` on the job.
5. **Interval:** `pollMs = (storeOpen || a PENDING/PRINTING job exists) ? STATION_POLL_OPEN_MS : STATION_POLL_CLOSED_MS`.
6. **Firmware offer:** when `LATEST_FIRMWARE`, `station.firmware !== LATEST_FIRMWARE.version`, the store is closed, and no PENDING or PRINTING job exists. `url = ${origin}/firmware/${file}`.
7. `config = { printerName: PRINTER_NAME, chunkSize: CHUNK_SIZE, chunkDelayMs: CHUNK_DELAY_MS, confirmTimeoutMs: CONFIRM_TIMEOUT_MS }`.

**Routes** (`export const dynamic = "force-dynamic"`):
- `pair`: `readJson` → `pairStation(String(body.code ?? ""), { firmware })`, which returns `{ stationId, token }`.
- `poll`: `authenticateStation(req.headers.get("authorization"))` → `parsePollRequest` → `pollStation(station, parsed, req.nextUrl.origin, new Date())`.
- Both use the `try/catch toErrorResponse` pattern with `Cache-Control: no-store`.

- [ ] **Step 1: Write the failing tests** (`station.test.ts`, calling the route handlers like `adminRoutes.test.ts` does)
  - `parear com código certo devolve token; código usado não serve de novo`.
  - `cinco códigos errados invalidam o código` → the 6th attempt with the right code → 403.
  - `código vencido` (now + 11 min) → 403.
  - `poll sem token ou com token errado devolve 401`.
  - `parear de novo derruba a estação antiga` → the old token gets 401.
  - `poll pega o trabalho NEW e devolve bytes ESC/POS` → base64-decoded bytes start with `1B 40 1C 2E 1B 74 02` and end with `1D 72 01`; the job becomes PRINTING with `leaseUntil = now + 90s`.
  - `resultado printed fecha o trabalho e marca o pedido impresso` → the queue order has `printed: true` and `print.status: "PRINTED"`.
  - Review Focus 1, `o mesmo resultado duas vezes não cria nada a mais`: send `printed` twice for a job whose order was edited during printing → exactly one CHANGED job.
  - `not_sent volta a esperar sem contar tentativa`.
  - `uncertain vira CHECK; prazo vencido vira CHECK e não volta para a fila`.
  - `três erros viram FAILED; o segundo erro espera 30 s`.
  - Review Focus 3, `duas consultas ao mesmo tempo não pegam o mesmo trabalho`: with one PENDING job, `Promise.all` of two polls → exactly one gets a job.
  - `trabalho TEST tem prioridade`.
  - `pendente de ontem é descartado`.
  - `pollMs é 3000 com a loja aberta e 60000 fechada sem trabalhos`.
  - `oferece firmware só com loja fechada e sem trabalhos`: use `vi.mock("@/lib/printing/firmware", ...)` with version `"9.9.9"`.
- [ ] **Step 2:** Run the DB tests.
  - Expected: the new tests FAIL.
- [ ] **Step 3:** Implement `station.ts`, `firmware.ts`, the routes and the `http.ts` mappings.
- [ ] **Step 4:** Run the unit and DB suites.
  - Expected: all pass.

### Task 7: Admin printer API and printer status in the queue poll

**Files:**
- Create: `lib/printing/admin.ts`, `app/api/admin/printer/route.ts`
- Modify: `app/api/admin/queue/route.ts` (add `printer` to the JSON)
- Test: `tests/integration/printerAdmin.test.ts`

**Interfaces:**
- Consumes: `createPairingCode`, `createJob` (TEST, `orderId null`, `manual true`), `getStoreOpen`, and the constants.
- Produces:
  - `type PrinterStatus = { configured: boolean; online: boolean; printerConnected: boolean; printerState: string | null; lastSeenAt: string | null; firmware: string | null; autoPrint: boolean; problem: string | null; waiting: number }`
  - `getPrinterStatus(now: Date): Promise<PrinterStatus>`:
    - `online` = `lastSeenAt` within `STATION_OFFLINE_OPEN_MS` (store open) or `STATION_OFFLINE_CLOSED_MS` (closed);
    - `waiting` = count of PENDING jobs;
    - `problem` is null when `!configured` or everything is fine. Otherwise the first that applies:
      - `"A estação está sem internet desde HH:mm"` (offline);
      - `"Impressora sem papel"`;
      - `"Tampa da impressora aberta"`;
      - `"Impressora desligada ou longe da estação"` (`!printerConnected`).
  - `printerAction(action: "code" | "test" | "autoPrint" | "remove", value: unknown, now: Date): Promise<unknown>`:
    - `code` → `{ code, expiresAt }`;
    - `test` → `{ ok: true }`, reusing an existing open TEST job;
    - `autoPrint` takes a boolean → `{ autoPrint }`;
    - `remove` deletes the stations and discards PENDING jobs with reason `"estação removida"` → `{ ok: true }`.
- Routes (session-protected, like the other `/api/admin/*` routes): `GET /api/admin/printer` → `{ printer: PrinterStatus }`; `POST /api/admin/printer` with `{ action, value }` → the action result. Unknown action → 400.
- The queue route response becomes `{ orders, isOpen, serverTime, printer }`.

- [ ] **Step 1: Write the failing tests**
  - `sem estação: configured false e problem null`.
  - `estação vista há 10 s com loja aberta está online`.
  - `estação vista há 2 min com loja aberta: problema "sem internet desde"`.
  - `impressora sem papel aparece como problema`.
  - `action code devolve 6 dígitos e expira em 10 min`.
  - `action test cria um TEST esperando; repetir não duplica`.
  - `action remove derruba o token`.
  - `rotas exigem login`: 401 without a session cookie.
  - `fila devolve printer junto`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run both suites.
  - Expected: all pass.

### Task 8: Panel UI (cards, banner, Impressora screen)

**Files:**
- Create: `lib/printing/view.ts`, `tests/unit/printView.test.ts`
- Create: `app/admin/impressora/page.tsx`, `app/admin/impressora/PrinterScreen.tsx`, `app/admin/PrinterBanner.tsx`
- Modify:
  - `app/admin/QueueProvider.tsx`: keep `printer` from the queue response; expose `printer: PrinterStatus | null` and `refresh`.
  - `app/admin/fila/QueueCard.tsx`: replace the `PRINTING_ENABLED` gating.
  - `app/admin/AdminShell.tsx`: render `<PrinterBanner/>` in the banner overlay next to `OfflineBanner`; add `{ href: "/admin/impressora", label: "Impressora" }` to `MORE_LINKS`.
  - `lib/config.ts`: remove `PRINTING_ENABLED` once it is unused.

**Interfaces:**
- Consumes: `QueueOrder.print` (Task 5); `PrinterStatus` and the `/api/admin/printer` routes (Task 7); the existing `act(id, "reprint" | "printed")`.
- Produces (`lib/printing/view.ts`, pure):
  - `printBadge(print: QueueOrder["print"], printer: PrinterStatus | null): { label: string; tone: "muted" | "info" | "ok" | "warn" | "error"; actions: ("confirm" | "retry")[] } | null`. Returns null when `printer` is null or not configured **and** `print` is null. Labels:
    - PENDING: `"Na fila de impressão"` (info), or `"Esperando a estação"` (warn) when `!printer?.configured || !printer.online`.
    - PRINTING: `"Imprimindo…"` (info).
    - PRINTED: `"Impresso"` (ok). For an order whose version changed, `printed:false` shows through the existing ALTERADO flow; no extra label.
    - CHECK: `"Conferir o cupom"` (warn), actions `["confirm", "retry"]`.
    - FAILED: `"Não imprimiu"` (error), actions `["retry"]`.
    - No job, but configured: `"Não impresso"` (muted). This keeps today's tag.
  - `printerSentence(p: PrinterStatus | null): { text: string; tone: "ok" | "warn" | "error" }`. Used on the Impressora screen:
    - `"Nenhuma estação configurada"` (warn);
    - `p.problem` (error);
    - `"Tudo certo. Imprimindo sozinho."` (ok, `autoPrint`);
    - `"Tudo certo. Impressão automática desligada."` (warn).

**QueueCard:**
- Shows the badge in `FlagRow` instead of the old `"Não impresso"` tag.
- CHECK shows two `btnSmall` buttons: **"Já saiu"** → `act(id, "printed")` and **"Imprimir de novo"** → `act(id, "reprint")`.
- FAILED shows **"Tentar de novo"** → `act(id, "reprint")`.
- The existing footer "Imprimir" button stays visible whenever `printer?.configured`.

**PrinterBanner:** renders `printer.problem` when `printer?.configured && printer.problem`, styled like `OfflineBanner` but `bg-amber-500 text-stone-950`, tapping navigates to `/admin/impressora`. Hidden while the queue itself is offline.

**PrinterScreen** (mobile-first, same stone/orange styles, 56 px tap targets):
1. Big status sentence (`printerSentence`), plus "Última conexão: HH:mm" when `lastSeenAt`, plus "N cupons esperando" when `waiting > 0`.
2. **Not configured, or "Configurar de novo" tapped** — numbered steps:
   1. "Ligue a estação na tomada. A luz pisca em azul."
   2. "No iPhone, abra Ajustes > Wi-Fi e entre na rede **Japa-Impressora**."
   3. "Na página que abrir, escolha o Wi-Fi da loja, digite a senha e este código:"
   - The code shows in very large digits, from `POST {action:"code"}`, with a minutes-left countdown and a "Gerar outro código" button.
   4. "Quando a luz ficar verde, toque em Imprimir teste."
3. Buttons:
   - **"Imprimir teste"** → `{action:"test"}`, then the toast-like notice "Teste enviado. Deve sair em alguns segundos.";
   - **"Imprimir sozinho"** toggle → `{action:"autoPrint"}`.
4. `<details>` **"Avançado"**: firmware version; "Desconectar estação" behind `window.confirm` → `{action:"remove"}`.
5. While open, polls `GET /api/admin/printer` every 3 s (skips while `document.hidden`).

- [ ] **Step 1:** Write `printView.test.ts`. Cover each `printBadge` row above (including both PENDING variants and the not-configured null), and each `printerSentence` branch.
- [ ] **Step 2:** Run `npx vitest run tests/unit/printView.test.ts` → FAIL.
- [ ] **Step 3:** Implement `view.ts`, then the components and the wiring.
- [ ] **Step 4:** Run `npx vitest run`, the DB suite, and `npx next lint`. Then `npx tsc --noEmit`.
  - Expected: all pass, with no new type errors.

### Task 9: Firmware for the ESP32-S3 station

**Files** (all new, under `firmware/estacao/`):
- `estacao.ino`
- `config.h`
- `storage.h/.cpp`
- `portal.h/.cpp`
- `net.h/.cpp`
- `printer.h/.cpp`
- `ota.h/.cpp`
- `led.h/.cpp`
- `README.md`
- `build.sh`
- `scripts/firmware-manifest.mjs` (writes `lib/printing/firmware.ts`)
- `.gitignore` entries: `firmware/estacao/build/`, `public/firmware/*.bin` are **kept** (committed artifacts are fine), `firmware/.arduino/`

**Interfaces:**
- Consumes: the station API from Task 6. The JSON shapes are `PollRequest` and `PollResponse`; pair takes `{ code, firmware }` → `{ stationId, token }`.
- Produces:
  - `build.sh build`:
    - compiles with arduino-cli into `firmware/estacao/build/`, then copies the app binary to `public/firmware/estacao-<VERSION>.bin`;
    - runs `node scripts/firmware-manifest.mjs <VERSION> public/firmware/estacao-<VERSION>.bin`, which rewrites `lib/printing/firmware.ts` with version, file, sha256 and size.
  - `build.sh flash <port>`: uploads over USB.
  - Pinned versions: core `esp32:esp32@3.1.1` (or the newest 3.x installable), `NimBLE-Arduino@2.x` and `ArduinoJson@7.x`, fixed in `build.sh`.
  - FQBN `esp32:esp32:esp32s3:PSRAM=opi,FlashSize=16M,PartitionScheme=app3M_fat9M_16MB,CDCOnBoot=cdc`. Use any 16 MB scheme with two OTA app slots, if that name differs in the installed core.

**Behaviour.** This implements the spec's "Programa da placa" section. These are the decisions the spec leaves open:
- **`config.h`:**
  - `FW_VERSION "1.0.0"`;
  - `DEFAULT_SERVER_URL ""` (filled once hosting is chosen; the portal has an "Endereço do servidor" field prefilled with it);
  - the UUIDs from Global Constraints;
  - `AP_SSID "Japa-Impressora"`, `PORTAL_TIMEOUT_MS 900000`;
  - `BOOT_BUTTON 0`, `RGB_PIN 48`;
  - `WIFI_REBOOT_AFTER_MS 600000`;
  - `BLE_RETRY_MS {1000,2000,5000,10000,30000}`, `SERVER_RETRY_MS {3000,5000,10000,30000}`;
  - `KEEPALIVE_STATUS_MS 60000`.
- **storage** (Preferences namespace `"estacao"`):
  - keys `ssid1`, `pass1`, `ssid2`, `pass2`, `server`, `token`, `printerAddr`;
  - journal keys `jobId` (int32), `phase` (0 none, 1 started, 2 finished) and `outcome` (string).
  - `journalStart(id)` / `journalFinish(id, outcome)` / `journalClear()` each commit immediately.
- **portal:**
  - softAP plus `DNSServer` (catch-all) plus `WebServer` on port 80, returning a single PT-BR HTML page:
    - network list from a Wi-Fi scan, password;
    - optional "Wi-Fi reserva" (collapsed);
    - 6-digit code;
    - "Endereço do servidor" (collapsed, prefilled).
  - On save: try the Wi-Fi (15 s) → `POST /api/station/pair` → store the token → show "Pronto! A luz vai ficar verde." → restart.
  - Errors shown on the page in plain words ("Senha do Wi-Fi errada", "Código vencido: gere outro no painel").
  - Captive-detection URLs (`/generate_204`, `/hotspot-detect.html`) redirect to `/`.
- **net:** one `NetworkClientSecure` with `setCACertBundle` (the core's built-in bundle) plus `HTTPClient` with `setReuse(true)`. `poll()` sends `PollRequest` JSON and parses `PollResponse` with ArduinoJson. A 401 means the token was revoked → clear the token and open the portal.
- **printer** (NimBLE central):
  - scan up to 10 s for the name `PRINTER_NAME` or the saved address; remember the address.
  - Connect and pick the write characteristic in this order: `BEF8D6C9…`, `2AF1`, `49535343-8841…`.
  - Subscribe to `2AF0` plus every other notify characteristic; the replies go into a small ring buffer.
  - `bool statusPaper(uint8_t& raw)` sends `10 04 04` and waits up to 2 s for 1 byte.
  - `PrintResult printJob(const uint8_t* data, size_t len)`:
    1. Pre-check with `statusPaper`: paper end → `NOT_SENT_PAPER`; not connected → `NOT_SENT_OFF`.
    2. Clear the reply buffer, then `journalStart`.
    3. Write chunks (writeNoResp, `chunkSize`/`chunkDelayMs` from the config). A write failure before the first chunk → `ERROR`; after it → `UNCERTAIN`.
    4. Wait up to `confirmTimeoutMs` for any reply byte that arrives after the last chunk. That is the `GS r 1` answer.
    5. Then `statusPaper`: paper end → `PAPER_OUT_AFTER`, else `PRINTED`. No reply → `UNCERTAIN`.
    6. `journalFinish`.
  - Reconnect with the backoff list. Every `KEEPALIVE_STATUS_MS` while idle, query `statusPaper` so the reported printer state is fresh.
- **main loop:**
  - boot → LED → if no `ssid1`/`token`, run the portal → connect Wi-Fi (`ssid1`, then `ssid2`) → NTP (`pool.ntp.org`, needed for TLS) → if the journal phase is 1, queue result `uncertain` for that job; if phase is 2, queue the stored outcome.
  - Loop: poll with pending results and `wantJob = printerConnected && results empty` → when a job arrives: base64-decode → `printJob` → queue the result → poll again immediately; otherwise wait `pollMs`.
  - Results are kept in RAM and in the journal until a poll returns 200.
  - Holding BOOT for 5 s → portal. Task watchdog is 60 s.
- **ota:**
  - when `firmware` is in the response, use `HTTPUpdate` over the same secure client; verify the size and SHA-256 (`Update.setMD5` is not enough; compute SHA-256 while streaming via mbedtls, or download into the OTA partition with `esp_https_ota` and check `esp_partition_get_sha256`).
  - On mismatch, abort. On success, reboot.
  - At boot: when `esp_ota_get_state_partition` is `ESP_OTA_IMG_PENDING_VERIFY`, call `esp_ota_mark_app_valid_cancel_rollback()` only after the first successful poll. Otherwise call `esp_ota_mark_app_invalid_rollback_and_reboot()` after 5 failed minutes.
- **led:** `rgbLedWrite(RGB_PIN, r, g, b)` in the spec's colours.
- **README.md** (PT-BR, short): first flash from the Mac (`./build.sh flash /dev/cu.usbmodem*`); how to update via OTA (`./build.sh build`, then deploy the site); the LED colour table.

- [ ] **Step 1:** Install the toolchain.
  - `brew install arduino-cli`, then `arduino-cli core update-index --additional-urls https://espressif.github.io/arduino-esp32/package_esp32_index.json && arduino-cli core install esp32:esp32@<pinned> --additional-urls …`, then `arduino-cli lib install "NimBLE-Arduino@<pinned>" "ArduinoJson@<pinned>"`.
  - Use `--config-dir firmware/.arduino` only if needed to avoid global state; record the exact versions in `build.sh`.
- [ ] **Step 2:** Write the firmware files.
- [ ] **Step 3:** Run `./firmware/estacao/build.sh build`.
  - Expected: it compiles with no errors, the binary is under 3 MB, `public/firmware/estacao-1.0.0.bin` exists, and `lib/printing/firmware.ts` holds the sha256.
- [ ] **Step 4:** Run `npx vitest run`.
  - Expected: all pass, including the firmware offer test, which mocks the module.

### Task 10: Simulated station, Mac BLE tool and end-to-end run

**Files:**
- Create: `tools/mac-ble/bttest.swift` (copy of the tested scratchpad tool), `tools/mac-ble/Info.plist`, `tools/mac-ble/build.sh` (builds `tools/mac-ble/build/BTTeste.app`, ad-hoc signed)
- Create: `scripts/estacao-simulada.mjs`
- Modify: `.gitignore` (`tools/mac-ble/build/`, `.estacao-simulada.json`)

**Interfaces:**
- Consumes: the station API (Task 6) and `/api/admin/printer` (Task 7).
- Produces: `node scripts/estacao-simulada.mjs --server http://localhost:3001 [--code 123456] [--ble] [--outcome printed|uncertain|not_sent|error] [--once]`:
  - **Pairing:** pairs with `--code` and saves the token in `.estacao-simulada.json`.
  - **Polling:** polls like the firmware.
  - **With `--ble`:**
    - writes the job bytes to a temp file and runs `open -W -n --env SECS=20 --env NOTIFY=1 --env WAIT_S=<confirm s> --env BYTES_FILE=… --env CHUNK=100 --env DELAY_MS=60 --stdout … tools/mac-ble/build/BTTeste.app --args print MPT-II`;
    - outcome `printed` when the output has a `RESPOSTA 2AF0` line after the `último pedaço enviado` line, else `uncertain`;
    - `not_sent`/`printer_off` when the output has `Não encontrei`.
  - **Without `--ble`:** reports `--outcome` (default `printed`).
  - Logs each step in PT-BR.

- [ ] **Step 1:** Write the tool, the build script and the simulator. Build the app.
- [ ] **Step 2 (controller runs this, with the real printer):**
  - start the dev server on port 3001 with `DATABASE_URL=postgresql://postgres:password@localhost:5432/cardapio_print_dev` (after `prisma db push` + seed on that DB);
  - log in, generate a code on `/admin/impressora`, run the simulator with `--code`, then `--ble`.
  - Create a real order in the panel → the cupom prints → the card shows "Impresso".
  - Edit it → ALTERADO prints.
  - Cancel it → CANCELADO prints.
  - "Imprimir teste" prints the test page.
  - Kill the simulator mid-run → the card ends at "Conferir o cupom" after 90 s.

### Task 11: Hardware test checklist and risk register

**Files:**
- Create: `docs/superpowers/notes/2026-11-estacao-testes-pendentes.md`
- Modify: `docs/superpowers/notes/2026-11-impressora.md` (add the 30/11 reply test: `DLE EOT` → `12`, `GS r 1` → `60` after 1.2 s and 3.0 s, plus the paper-out result once known)

Content (PT-BR, checklist form):
- **Tests when the board arrives:**
  - first flash;
  - portal on iPhone;
  - pairing;
  - test print;
  - 24 h soak;
  - router off 5 min;
  - power cut of board and printer;
  - printer off/on;
  - printer out of range;
  - paper out before and during a cupom;
  - lid open;
  - OTA to 1.0.1 and forced rollback;
  - BOOT 5 s reconfigure;
  - Wi-Fi reserva;
  - TLS against the real host;
  - memory headroom (`ESP.getFreeHeap()`/`getFreePsram()` logged);
  - printer auto-sleep over 8 h idle.
- **Unvalidated risks**, each with a mitigation:
  - printer sleep and battery on the charger;
  - paper-out codes;
  - clone variance after a printer swap;
  - Wi-Fi 2.4 GHz only;
  - hosting not chosen (`DEFAULT_SERVER_URL` empty, `STATION_POLL_CLOSED_MS` vs Neon compute hours);
  - token readable with physical access;
  - the other session's AdminShell edits to merge.

- [ ] **Step 1:** Write both docs.
- [ ] **Step 2:** Run the final full verification: unit, DB, `npx tsc --noEmit`, `npx next lint`, firmware build.
