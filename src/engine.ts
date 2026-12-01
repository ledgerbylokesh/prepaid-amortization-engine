import { csv } from './csv.js'
import { code, currency, day, decimal, flag, InputError, isoDay, DAY_MS, minor, object } from './safety.js'

export function readSchedule(input: unknown) {
  const row = object(input, 'schedule')
  const unit = currency(row.currency)
  const amount = minor(row.amount, unit, 'amount')
  const prior = minor(row.prior, unit, 'prior')
  const eligibleFrom = day(row.voucherDate, 'voucherDate')
  const start = day(row.start, 'start')
  const end = day(row.end, 'end')
  const cutoff = day(row.cutoff, 'cutoff')
  const capitalized = flag(row.capitalized, 'capitalized')
  const prepaid = code(row.prepaid, 'prepaid')
  const expense = code(row.expense, 'expense')
  if (end < start || end - start > 36600) throw new InputError('end', 'coverage must be between one day and 100 years')
  if (amount <= 0n || prior > amount || (!capitalized && prior > 0n)) throw new InputError('amount/prior', 'invalid amount or opening recognition')
  if (expense === prepaid) throw new InputError('accounts', 'prepaid and expense accounts must differ')
  return { company: code(row.company, 'company'), id: code(row.id, 'id'), unit, amount, prior,
    eligibleFrom, start, end, cutoff, capitalized, prepaid, expense,
    priorPeriod: flag(row.priorPeriod ?? false, 'priorPeriod'), termsChanged: flag(row.termsChanged ?? false, 'termsChanged') }
}

export function calculatePrepaid(input: unknown) {
  const s = readSchedule(input)
  const covered = s.end - s.start + 1
  const consumed = (on: number) => Math.max(0, Math.min(covered, on - s.start + 1))
  const denominator = BigInt(covered)
  const target = (on: number) => (s.amount * BigInt(consumed(on)) * 2n + denominator) / (denominator * 2n)
  const opening = s.capitalized ? s.amount - s.prior : 0n
  const eligible = s.eligibleFrom <= s.cutoff
  const capitalization = eligible && !s.capitalized ? s.amount : 0n
  const due = target(s.cutoff) - s.prior
  const expense = eligible && due > 0n ? due : 0n
  const recognized = s.prior + expense
  const closing = opening + capitalization - expense
  const reviews: string[] = []
  if (due < 0n) reviews.push('Prior recognition exceeds cutoff target')
  if (s.termsChanged) reviews.push('Terms changed')
  if (eligible && s.cutoff > s.end && expense > 0n) reviews.push('Coverage has ended')
  if (s.priorPeriod && expense > 0n) reviews.push('Prior-period catch-up')

  const journal: Array<{kind: string; account: string; debit: string; credit: string}> = []
  const addPair = (kind: string, debit: string, credit: string, amount: bigint) => {
    if (amount === 0n) return
    const zero = decimal(0n, s.unit)
    const value = decimal(amount, s.unit)
    journal.push({ kind, account: debit, debit: value, credit: zero }, { kind, account: credit, debit: zero, credit: value })
  }
  addPair('Capitalization', s.prepaid, s.expense, capitalization)
  addPair('Amortization', s.expense, s.prepaid, expense)

  const forecast: Array<{month: string; amount: string}> = []
  let allocated = recognized
  let cursor = Math.max(s.cutoff + 1, s.start, s.eligibleFrom)
  while (cursor <= Math.max(s.end, s.eligibleFrom) && allocated < s.amount) {
    const firstOfNextMonth = new Date(cursor * DAY_MS)
    firstOfNextMonth.setUTCDate(1)
    firstOfNextMonth.setUTCMonth(firstOfNextMonth.getUTCMonth() + 1)
    const next = firstOfNextMonth.getTime() / DAY_MS
    const delta = target(next - 1) - allocated
    if (delta > 0n) {
      forecast.push({ month: isoDay(cursor).slice(0, 7), amount: decimal(delta, s.unit) })
      allocated += delta
    }
    cursor = next
  }
  const record = s.company + '|' + s.id
  const cutoff = isoDay(s.cutoff)
  const exact = (amount: bigint) => decimal(amount, s.unit)
  return { record, key: record + '|' + cutoff, cutoff, covered, consumed: consumed(s.cutoff), eligible,
    currency: s.unit, opening: exact(opening), capitalization: exact(capitalization), expense: exact(expense),
    recognized: exact(recognized), closing: exact(closing), fullyAmortized: recognized === s.amount && closing === 0n,
    reviews, journal, forecast }
}

type Preview = ReturnType<typeof calculatePrepaid>
export function reconcile(preview: Preview) {
  const read = (amount: string) => minor(amount, preview.currency, 'amount')
  const debit = preview.journal.reduce((sum, line) => sum + read(line.debit), 0n)
  const credit = preview.journal.reduce((sum, line) => sum + read(line.credit), 0n)
  const movement = read(preview.capitalization) + read(preview.expense)
  const expectedClosing = read(preview.opening) + read(preview.capitalization) - read(preview.expense)
  return debit === credit && debit === movement && expectedClosing === read(preview.closing)
}

export function createSimulation() {
  const successful = new Map<string, {fingerprint: string; preview: Preview}>()
  const latest = new Map<string, Preview>()
  return (input: unknown, controls: {approved: boolean; periodOpen: boolean; transientFailure?: boolean}) => {
    const preview = calculatePrepaid(input)
    const terms = readSchedule(input)
    const approved = flag(controls.approved, 'approved')
    const open = flag(controls.periodOpen, 'periodOpen')
    const failed = flag(controls.transientFailure ?? false, 'transientFailure')
    const fingerprint = JSON.stringify(terms, (_, value) => typeof value === 'bigint' ? value.toString() : value)
    const previous = successful.get(preview.key)
    const last = latest.get(preview.record)
    let status: string
    if (previous) status = previous.fingerprint === fingerprint ? 'duplicate' : 'conflict'
    else if (last && (preview.cutoff < last.cutoff || preview.currency !== last.currency ||
      !terms.capitalized || minor(last.recognized, last.currency, 'previous recognition') !== terms.prior)) status = 'stale-opening'
    else if (!preview.journal.length) status = 'no-journal'
    else if (preview.reviews.length && !approved) status = 'review-required'
    else if (!open) status = 'period-closed'
    else if (failed) status = 'retryable'
    else {
      if (!reconcile(preview)) throw new Error('Preview reconciliation failed')
      successful.set(preview.key, { fingerprint, preview })
      latest.set(preview.record, preview)
      status = 'simulated'
    }
    return { status, preview }
  }
}

export function journalCsv(preview: Preview): string {
  return csv(['Record', 'Cutoff', 'Currency', 'Kind', 'Account', 'Debit', 'Credit'],
    preview.journal.map(line => [preview.record, preview.cutoff, preview.currency, line.kind, line.account, line.debit, line.credit]))
}
