import { readFile } from 'node:fs/promises'
import { calculatePrepaid, journalCsv, mockCollection, object } from '../dist/index.js'
const load = (file) => readFile(new URL(`../sample-data/${file}.json`, import.meta.url), 'utf8').then(JSON.parse)
const schedules = mockCollection(await load('odata'), row => object(row, 'row'))
for (const schedule of schedules) {
  const result = calculatePrepaid(schedule)
  console.log(result.record, result.currency, result.closing, result.reviews.join('; '))
}
console.log(journalCsv(calculatePrepaid(schedules[0])))
console.log('SharePoint sample rows:', mockCollection((await load('sharepoint')).PrepaidRegister, item => object(item, 'item').fields).length)
