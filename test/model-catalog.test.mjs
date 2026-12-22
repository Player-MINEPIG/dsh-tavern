import test from 'node:test'
import assert from 'node:assert/strict'
import { loadModelCatalog } from '../packages/client/src/model-catalog.js'

test('model catalog follows the current Remote owner and never retries failures on another namespace', async () => {
  let models, legacyCalls = 0
  const ctx = {
    get(key) { assert.equal(key, 'remote.models'); return models },
    remote: { session: { modelCatalog() { legacyCalls++; return { ok: true, value: 'legacy' } } } },
  }
  assert.equal((await loadModelCatalog(ctx)).value, 'legacy')
  models = { catalog: () => ({ ok: true, value: 'current' }) }
  assert.equal((await loadModelCatalog(ctx)).value, 'current')
  models = { catalog() { throw Error('disconnected') } }
  await assert.rejects(loadModelCatalog(ctx), /disconnected/)
  assert.equal(legacyCalls, 1)
})
