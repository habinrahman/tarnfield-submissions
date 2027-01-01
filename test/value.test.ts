import assert from 'node:assert/strict'
import { test } from 'node:test'
import { valueText } from '../lib/value'

test('the value bar says what the insured value needs, and when a rule asks for more', () => {
  assert.equal(valueText(10e6, 10e6, 'underwriter'), 'By value, $10.0M needs an underwriter.')
  assert.equal(
    valueText(64e6, 46e6, 'cuo'),
    'By value, $46.0M needs a senior underwriter. $64.0M needs the Chief Underwriting Officer.',
  )
  assert.equal(
    valueText(9e6, null, 'senior_underwriter'),
    'By value, $9.0M needs an underwriter. A rule raises it to a senior underwriter.',
  )
  assert.match(valueText(31e6, 28e6, 'senior_underwriter'), /both totals need a senior underwriter/)
})
