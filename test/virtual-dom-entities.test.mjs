import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { buildVirtualDOM } from '../scripts/build-card-worker.mjs'
import { atob as decodeTable } from '../packages/client/src/play/virtual-dom-atob.js'

test('virtual DOM entity tables decode full bytes and both padding lengths', () => {
  for (const size of [1, 2, 3, 256, 257, 258]) {
    const bytes = Buffer.from(Array.from({ length: size }, (_, index) => index))
    assert.equal(decodeTable(bytes.toString('base64')), bytes.toString('latin1'))
  }
  assert.throws(() => decodeTable('A!AA'), /Invalid base64/)
})

test('the card bundle uses patched DOM modules and a non-native canvas', async () => {
  const { metafile, outputFiles } = await buildVirtualDOM()
  const inputs = Object.keys(Object.values(metafile.outputs)[0].inputs)
  assert.ok(!inputs.some(path => path.endsWith('linkedom/worker.js')))
  const roots = new Set(inputs.map(path => path.match(/^(.*\/domutils)\//)?.[1]).filter(Boolean))
  assert.equal(roots.size, 1)
  const { version } = JSON.parse(readFileSync([...roots][0] + '/package.json', 'utf8'))
  const [major, minor] = version.split('.').map(Number)
  assert.ok(major > 4 || (major === 4 && minor >= 1), version)

  const dom = runInNewContext(outputFiles[0].text + '\n__TavernDOM')
  const { document } = dom.parseHTML('<html><body><p>A&amp;B &#x1F340;</p><canvas></canvas></body></html>')
  assert.equal(document.querySelector('body > p:first-child').textContent, 'A&B 🍀')
  assert.equal(document.querySelector('canvas').getContext('2d'), null)
})
