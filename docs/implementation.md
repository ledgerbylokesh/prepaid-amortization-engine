# Business requirements and implementation

1. Capture legal entity, schedule ID, ISO voucher and coverage dates, cutoff,
   one currency, prepaid and expense accounts, total, and opening recognition.
2. Validate those fields, use inclusive UTC calendar days, calculate cumulative
   pro-rata recognition with half-up rounding in integer minor units, then
   subtract the confirmed opening recognition. Preserve the final residual.
3. Preview capitalization and expense as two balanced pairs. Check that both
   journal sides equal the movements and opening plus movements equals closing.
   The forecast allocates the residual by month, including a later eligible
   voucher and round-off. Forecast rows are projections of expense.
4. Require review for changed terms, exceeded cumulative target, late recovery
   or prior-period treatment; enforce period open, keep failed simulations
   retryable and check normalized record, cutoff and full payload. A later
   successful run must carry forward the last confirmed actual recognition.
5. Run the CLI sample and inspect the CSV. Use the list sample to prototype a
   register with a unique indexed single-line `ScheduleKey`, text decimals,
   number version and review state. Apply optimistic concurrency and enforce
   durable uniqueness in a real store before concurrent use.

Architecture: shared validation and exact money, isolated calculation and
in-memory simulation, CSV presentation edge and injected read-only transport.
The calculation assumes a calendar-day method, one currency and a full prepaid
transfer at voucher eligibility. Fiscal rules, taxes, FX, adjustments,
durable stores and ERP posting are beyond the example.

[Microsoft accrual schemes](https://learn.microsoft.com/en-us/dynamics365/finance/general-ledger/tasks/create-accrual-schemes) ·
[Microsoft general journal import](https://learn.microsoft.com/en-us/dynamics365/guidance/resources/import-general-journals)
