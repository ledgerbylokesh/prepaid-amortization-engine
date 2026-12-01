import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { calculatePrepaid, createSimulation, journalCsv, minor, reconcile, unique, mockCollection } from '../dist/index.js'
const {value: fixtures} = JSON.parse(readFileSync(new URL('../sample-data/odata.json', import.meta.url)))
const fixture = fixtures[0]
const calc = (fields = {}) => calculatePrepaid({...fixture,...fields})
const m = amount => minor(amount, 'INR', 'test')
const presets = [
  ['New', '900.00', '300.00', '600.00'],
  ['Ongoing', '0.00', '300.00', '290.00'],
  ['Future coverage', '300.00', '0.00', '300.00'],
  ['Final', '0.00', '100.00', '0.00'],
  ['Accumulated', '900.00', '610.00', '290.00'],
]
for (const [index, [name, capitalized, expense, closing]] of presets.entries()) {
  test(name + ' prepaid scenario reconciles', () => {
    const r = calculatePrepaid(fixtures[index])
    assert.deepEqual([r.capitalization,r.expense,r.closing],[capitalized,expense,closing])
    assert.ok(reconcile(r))
    if (capitalized !== '0.00') assert.deepEqual(r.journal.slice(0,2).map(x=>x.account), ['A100','A600'])
    if (expense !== '0.00') assert.deepEqual(r.journal.slice(-2).map(x=>x.account), ['A600','A100'])
  })
}

test('consolidated opening, capitalization, expense, closing and forecast reconcile', () => {
  const results=fixtures.map(calculatePrepaid)
  for (const [field, total] of Object.entries({opening:69000n,capitalization:210000n,expense:131000n,closing:148000n})) {
    assert.equal(results.reduce((sum,row)=>sum+m(row[field]),0n),total)
  }
  assert.equal(results.filter(r=>r.fullyAmortized).length,1)
  const forecast=results.flatMap(r=>r.forecast)
  for (const [month,total] of [['2026-05',119000n],['2026-06',29000n]]) {
    assert.equal(forecast.filter(r=>r.month===month).reduce((sum,r)=>sum+m(r.amount),0n),total)
  }
})

test('same day, leap day and coverage across a fiscal-year boundary', () => {
  assert.equal(calc({voucherDate:'2024-02-29',start:'2024-02-29',end:'2024-02-29',cutoff:'2024-02-29'}).expense,'900.00')
  const r=calc({voucherDate:'2026-03-30',start:'2026-03-30',end:'2026-04-02',cutoff:'2026-03-31'})
  assert.equal(r.covered,4)
  assert.equal(r.expense,'450.00')
  assert.deepEqual(r.forecast,[{month:'2026-04',amount:'450.00'}])
})

test('future voucher delays catch-up beyond expired coverage', () => {
  const r=calc({voucherDate:'2026-08-02'})
  assert.equal(r.eligible,false)
  assert.equal(r.expense,'0.00')
  assert.equal(r.capitalization,'0.00')
  assert.deepEqual(r.forecast,[{month:'2026-08',amount:'900.00'}])
})

test('invalid dates, amounts, opening balances, flags and accounts fail explicitly', () => {
  for (const fields of [{amount:'0'}, {amount:'-3'}, {amount:'10.001'}, {start:'2026-04-31'}, {cutoff:''},
    {end:'2026-03-01'}, {prior:'1'}, {prior:'901',capitalized:true}, {capitalized:'true'}, {expense:'A100'}]) {
    assert.throws(()=>calc(fields), {name:'InputError'})
  }
})

test('rounding residue is absorbed and completed items have no journal', () => {
  const short={voucherDate:'2026-01-30',start:'2026-01-30',end:'2026-02-01',amount:'1.00'}
  assert.equal(calc({...short,cutoff:'2026-01-31'}).expense,'0.67')
  assert.equal(calc({...short,cutoff:'2026-01-31'}).forecast[0].amount,'0.33')
  assert.equal(calc({...short,cutoff:'2026-02-01',prior:'0.67',capitalized:true}).expense,'0.33')
  assert.deepEqual(calc({...short,cutoff:'2026-02-01',prior:'1',capitalized:true}).journal,[])
  assert.equal(calc({...short,cutoff:'2026-01-31',currency:'KWD'}).expense,'0.667')
})

test('explicit review, closed period, transient retry, duplicate, conflict and stale opening', () => {
  const run=createSimulation()
  const edited={...fixture, termsChanged:true}
  const approved={approved:true,periodOpen:true}
  assert.equal(run(edited,{...approved,approved:false}).status,'review-required')
  assert.equal(run(edited,{...approved,periodOpen:false}).status,'period-closed')
  assert.equal(run(edited,{...approved,transientFailure:true}).status,'retryable')
  assert.equal(run(edited,approved).status,'simulated')
  assert.equal(run(edited,approved).status,'duplicate')
  assert.equal(run({...edited,amount:'1000'},approved).status,'conflict')
  assert.equal(run({...edited,cutoff:'2026-05-31'},approved).status,'stale-opening')
  assert.equal(run({...edited,cutoff:'2026-05-31',capitalized:true,prior:'300'},approved).status,'simulated')
  const excess=calc({prior:'400', capitalized:true})
  assert.match(excess.reviews[0],/exceeds/)
  assert.match(journalCsv(calc()), /Capitalization/)
})

test('duplicate source identities and invalid fixture envelopes fail', () => {
  assert.throws(()=>unique(fixtures.concat(fixtures[0]),r=>r.company+'|'+r.id),/duplicate/)
  assert.throws(()=>mockCollection({value:{}},r=>r),/array/)
  const r=calc()
  assert.equal(reconcile({...r,closing:'1.00'}),false)
})
