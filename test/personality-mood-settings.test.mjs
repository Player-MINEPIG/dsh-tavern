import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { PersonalityMood } from '../packages/personality/src/mood.js'
import { createMoodTimeline } from './helpers/mood-timeline.mjs'

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'mood-settings-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const store = new PersonalityMood(directory, { now: () => 0 })
  return { directory, store }
}

test('new resources enable automatic mood while saved and imported OFF choices survive restarts', t => {
  const { directory, store } = fixture(t)
  assert.equal(store.read('new', 'session').automatic, true)
  assert.equal(store.read('new', 'session').assessmentModel, null)
  const disabled = store.change('new', 'session', { expectedRevision: 0, automatic: false })
  assert.equal(new PersonalityMood(directory).read('new', 'session').automatic, false)
  const imported = store.importIntoNewCard('copy', store.exportResource('new'))
  assert.equal(imported.automatic, false)
  assert.equal(imported.assessmentModel, null)
  store.bind('shared', 'session', { expectedRevision: 0, resourceId: disabled.resourceId })
  assert.equal(store.read('shared', 'session').automatic, false)
  mkdirSync(join(directory, 'moods'), { recursive: true })
  writeFileSync(store.file('legacy'), JSON.stringify({ revision: 0, automatic: false, slots: {}, reviewed: {} }))
  assert.equal(store.read('legacy', 'session').automatic, false)
  assert.equal(store.read('legacy', 'session').assessmentModel, null)
  const legacy = store.exportResource('legacy')
  delete legacy.record.assessmentModel
  assert.equal(store.importIntoNewCard('legacy-copy', legacy).automatic, false)
  assert.equal(store.read('legacy-copy').assessmentModel, null)
})

test('assessment model belongs to the shared mood resource and survives independent exports and imports', t => {
  const { directory, store } = fixture(t)
  const selected = { provider: 'judge-provider', model: 'judge-model' }
  const state = store.change('source', 'session', { expectedRevision: 0, assessmentModel: selected })
  selected.model = 'changed outside store'
  const expected = { provider: 'judge-provider', model: 'judge-model' }
  assert.deepEqual(new PersonalityMood(directory).read('source', 'session').assessmentModel, expected)
  store.bind('shared', 'session', { expectedRevision: 0, resourceId: state.resourceId })
  assert.deepEqual(store.read('shared', 'session').assessmentModel, expected)
  const listing = store.listResources().find(row => row.id === state.resourceId)
  listing.assessmentModel.model = 'changed outside cache'
  assert.deepEqual(store.listResources().find(row => row.id === state.resourceId).assessmentModel, expected)
  const exported = store.exportResource('source')
  assert.deepEqual(exported.record.assessmentModel, expected)
  const imported = store.importIntoNewCard('copy', exported)
  assert.deepEqual(imported.assessmentModel, expected)
  assert.notEqual(imported.resourceId, state.resourceId)
  store.change('source', 'session', { expectedRevision: state.revision, assessmentModel: null })
  assert.equal(store.read('shared', 'session').assessmentModel, null)
  assert.deepEqual(store.read('copy', 'session').assessmentModel, expected)
})

test('invalid assessment routes are rejected before settings or bindings change', t => {
  const { store } = fixture(t)
  const before = store.read('source', 'session'), exported = store.exportResource('source')
  for (const assessmentModel of [false, [], {}, { provider: 'p' }, { provider: '', model: 'm' },
    { provider: 'p', model: 12 }, { provider: 'p', model: 'm', secret: 'unsupported' },
    { provider: 'p'.repeat(181), model: 'm' }, { provider: 'p', model: 'm'.repeat(301) }]) {
    assert.throws(() => store.change('source', 'session', { expectedRevision: before.revision, automatic: false, assessmentModel }), TypeError)
    assert.deepEqual(store.read('source', 'session'), before)
    const resource = structuredClone(exported)
    resource.record.assessmentModel = assessmentModel
    assert.throws(() => store.importResource('source', 'session', { expectedRevision: before.revision, resource }), TypeError)
    assert.deepEqual(store.read('source', 'session'), before)
  }
})

test('mood assessment uses its configured model and returns to the captured session route when cleared', async t => {
  const { directory } = fixture(t)
  const f = createMoodTimeline(directory, () => ({ moods: null }))
  t.after(() => f.dispose())
  await f.turn('谢谢你完成第一项检查。')
  assert.equal(f.calls[0].provider, 'offline')
  assert.equal(f.calls[0].model, 'test')
  f.moods.change('p', 's', { expectedRevision: f.read().revision, assessmentModel: { provider: 'assessment-provider', model: 'assessment-model' } })
  await f.turn('谢谢你完成第二项检查。')
  assert.equal(f.calls[1].provider, 'assessment-provider')
  assert.equal(f.calls[1].model, 'assessment-model')
  f.moods.change('p', 's', { expectedRevision: f.read().revision, assessmentModel: null })
  await f.turn('谢谢你完成第三项检查。')
  assert.equal(f.calls[2].provider, 'offline')
  assert.equal(f.calls[2].model, 'test')
  f.moods.change('p', 's', { expectedRevision: f.read().revision, automatic: false })
  await f.turn('谢谢你完成第四项检查。')
  assert.equal(f.calls.length, 3)
  assert.deepEqual(f.errors, [])
})
