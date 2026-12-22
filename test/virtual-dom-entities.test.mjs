import test from 'node:test'
import assert from 'node:assert/strict'
import { atob as decodeTable } from '../packages/client/src/play/virtual-dom-atob.js'

test('virtual DOM entity tables decode full bytes and both padding lengths', () => {
  for (const size of [1, 2, 3, 256, 257, 258]) {
    const bytes = Buffer.from(Array.from({ length: size }, (_, index) => index))
    assert.equal(decodeTable(bytes.toString('base64')), bytes.toString('latin1'))
  }
  assert.throws(() => decodeTable('A!AA'), /Invalid base64/)
})
