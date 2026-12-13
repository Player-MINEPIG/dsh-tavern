import { test } from 'node:test'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { PersonalityMood } from '../packages/personality/src/mood.js'
import { MOOD_FAMILIES, moodFeeling } from '../packages/personality/src/mood-model.js'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'mood-resources-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  let now = 0
  const create = () => new PersonalityMood(dir, { now: () => now, nameFor: id => 'Card ' + id })
  return { dir, store: create(), create, time: value => { now = value } }
}
const wheel = (family, intensity, extra = {}) => ({ family, intensity, ...extra })
const change = (store, id, moods, session = 'project') => store.change(id, session, { expectedRevision: store.read(id, session).revision, moods })

test('families share precise graded and independent anger vocabulary', () => {
  assert.equal(MOOD_FAMILIES.length, 6)
  assert.equal(moodFeeling('joy', 1), '有点高兴')
  assert.equal(moodFeeling('anger', 3), '暴怒')
  assert.equal(moodFeeling('anger', 1, 'unfair'), '愤慨')
  assert.equal(moodFeeling('anger', 3, 'blocked'), '恼火')
  assert.throws(() => moodFeeling('joy', 2, 'unfair'), TypeError)
})

test('default resources are independent; explicit shared binding and deletion retain the same object', t => {
  const { store, create } = fixture(t)
  const a = store.read('a', 'project'), b = store.read('b', 'project')
  assert.notEqual(a.resourceId, b.resourceId)
  assert.equal(a.resourceName, 'Card a')
  assert.equal(store.hasSavedMood('a'), false)
  store.bind('b', 'project', { expectedRevision: 0, resourceId: a.resourceId })
  assert.equal(store.hasSavedMood('b'), true)
  change(store, 'a', [wheel('joy', 3), wheel('fear', 1)])
  assert.equal(store.read('b', 'project').moods.length, 2)
  assert.equal(store.listResources().find(row => row.id === a.resourceId).revision, 1)
  store.remove('a')
  assert.equal(create().read('b', 'project').moods.length, 2)
  assert.equal(create().resource(a.resourceId).record.revision, 1)
})

test('unchanged wheel items keep their original strength and clock when another item changes', t => {
  const { store, create, time } = fixture(t)
  change(store, 'a', [wheel('anger', 3, { variant: 'unfair' }), wheel('joy', 1)])
  time(4 * 3600000)
  const read = store.read('a', 'project')
  assert.equal(read.moods[0].intensity, 2)
  change(store, 'a', [read.moods[0], wheel('joy', 3)])
  const original = store.exportResource('a').record.slots.global.moods[0]
  assert.equal(original.intensity, 3)
  assert.equal(original.updatedAt, 0)
  time(8 * 3600000)
  const moods = create().read('a', 'project').moods
  assert.equal(moods.find(mood => mood.family === 'anger').intensity, 1)
  assert.equal(moods.find(mood => mood.family === 'joy').intensity, 2)
  assert.equal(moods.find(mood => mood.family === 'anger').feeling, '愤慨')
})

test('import copies shared raw clocks into independent resources', t => {
  const { store, time } = fixture(t)
  store.change('a', 'source', { expectedRevision: 0, moods: [wheel('sad', 3, { reason: 'failed check' })] }, 'event')
  const full = store.exportResource('a'), snapshot = store.exportResource('a', 'source')
  time(4 * 3600000)
  const imported = store.importResource('b', 'target', { expectedRevision: 0, resource: snapshot })
  assert.notEqual(imported.resourceId, store.read('a', 'source').resourceId)
  assert.equal(imported.moods[0].updatedAt, 0)
  assert.equal(imported.moods[0].intensity, 2)
  assert.equal(store.exportResource('b').record.slots.global.moods[0].intensity, 3)
  const cardCopy = store.importResource('c', undefined, { expectedRevision: 0, resource: full })
  assert.equal(cardCopy.mood.intensity, 2)
  assert.equal(store.read('c', 'target').mood.intensity, 2)
  assert.equal(store.read('c', 'source').mood.intensity, 2)
  change(store, 'b', [wheel('joy', 3)], 'target')
  assert.equal(store.read('a', 'source').moods[0].family, 'sad')
  time(20 * 3600000)
  assert.equal(store.importResource('d', 'target', { expectedRevision: 0, resource: snapshot }).mood, null)
})

test('resource switches cannot replay an old write even when both resources have equal revisions', t => {
  const { store } = fixture(t)
  const a = change(store, 'a', [wheel('joy', 2)]), b = change(store, 'b', [wheel('fear', 2)])
  const moved = store.bind('a', 'project', { expectedRevision: a.revision, resourceId: b.resourceId })
  const returned = store.bind('a', 'project', { expectedRevision: moved.revision, resourceId: a.resourceId })
  assert.equal(returned.revision, a.revision + 2)
  assert.throws(() => store.change('a', 'project', { expectedRevision: a.revision, moods: [] }), { code: 'MOOD_REVISION_CONFLICT' })
  assert.equal(store.read('a', 'project').moods[0].family, 'joy')
})

test('shared edits invalidate every bound card and stale concurrent writers receive a conflict', t => {
  const { store, create } = fixture(t)
  const a = store.read('a', 'project')
  store.bind('b', 'project', { expectedRevision: 0, resourceId: a.resourceId })
  const before = store.read('b', 'project'), second = create()
  change(second, 'a', [wheel('joy', 2)])
  assert.throws(() => store.change('b', 'project', { expectedRevision: before.revision, moods: [] }), { code: 'MOOD_REVISION_CONFLICT' })
  change(second, 'b', [])
  assert.equal(store.read('a', 'project').mood, null)
})

test('legacy slots become shared with complete backups, original clocks and scheduler identity', t => {
  const { store, dir, time } = fixture(t)
  const old = { revision: 2, automatic: true, slots: {
    global: { revision: 1, mood: { feeling: 'a custom feeling', intensity: 5, reason: '', source: 'manual', updatedAt: 0 } },
    [createHash('sha256').update('source').digest('hex')]: { revision: 2, mood: { feeling: 'worried', intensity: 3, reason: 'the failed request', source: 'event', updatedAt: 100 } },
  }, reviewed: { existing: 5 } }
  mkdirSync(join(dir, 'moods'), { recursive: true })
  writeFileSync(store.file('legacy'), JSON.stringify(old))
  assert.equal(store.hasSavedMood('legacy'), true)
  time(4 * 3600000)
  assert.equal(store.read('legacy', 'source').moods[1].source, 'event')
  assert.equal(store.read('legacy', 'source').moods.length, 2)
  assert.equal(store.read('legacy', 'other').mood.intensity, 3)
  assert.deepEqual(store.record('legacy').legacySlots, old.slots)
  assert.deepEqual(store.record('legacy').reviewed, old.reviewed)
  const exported = store.exportResource('legacy')
  const imported = store.importResource('copy', undefined, { expectedRevision: 0, resource: exported })
  assert.equal(imported.moods[0].feeling, 'a custom feeling')
  assert.equal(imported.moods[0].updatedAt, 0)
  assert.equal(store.read('copy', 'source').moods[1].source, 'event')
  assert.equal(store.read('copy', 'source').moods.length, 2)
  assert.equal(JSON.parse(readFileSync(store.file('legacy'), 'utf8')).resourceId, store.read('legacy', 'source').resourceId)
})

test('invalid imported data never changes a binding or its existing moods', t => {
  const { store } = fixture(t)
  const state = change(store, 'a', [wheel('joy', 2)])
  const resource = store.exportResource('a')
  resource.record.slots.global.moods[0].updatedAt = 'yesterday'
  assert.throws(() => store.importResource('a', 'project', { expectedRevision: state.revision, resource }), TypeError)
  assert.equal(store.read('a', 'project').resourceId, state.resourceId)
  assert.equal(store.read('a', 'project').moods[0].family, 'joy')
})


test('new-card import creates exactly one resource and validates before touching storage', t => {
  const { store } = fixture(t)
  change(store, 'a', [wheel('joy', 2)])
  const resource = store.exportResource('a'), before = store.listResources().length
  const imported = store.importIntoNewCard('copy', resource)
  assert.equal(store.listResources().length, before + 1)
  assert.equal(imported.revision, 0)
  assert.equal(imported.moods[0].family, 'joy')
  assert.equal(store.hasSavedMood('copy'), true)
  assert.throws(() => store.importIntoNewCard('copy', resource), { code: 'MOOD_REVISION_CONFLICT' })
  assert.equal(store.listResources().length, before + 1)
  for (const mutate of [
    value => { value.record.revision = Number.MAX_SAFE_INTEGER },
    value => { value.record.slots.global = {} },
    value => { value.record.slots.global.moods = {} },
    value => { value.record.slots.global.moods[0].updatedAt = Number.MAX_SAFE_INTEGER },
    value => { value.record.slots.global.moods[0].updatedAt = -1 },
  ]) {
    const invalid = structuredClone(resource)
    mutate(invalid)
    assert.throws(() => store.importIntoNewCard('invalid', invalid), TypeError)
    assert.equal(store.hasSavedMood('invalid'), false)
    assert.equal(store.listResources().length, before + 1)
  }
})

test('a failed final import CAS leaves no orphan resource', t => {
  const { store } = fixture(t)
  const state = change(store, 'a', [wheel('joy', 2)]), resource = store.exportResource('a')
  const count = store.listResources().length
  store.bind = () => { throw Object.assign(new Error('conflict'), { code: 'MOOD_REVISION_CONFLICT' }) }
  assert.throws(() => store.importResource('a', 'project', { expectedRevision: state.revision, resource }), { code: 'MOOD_REVISION_CONFLICT' })
  assert.equal(store.listResources().length, count)
  assert.equal(store.read('a', 'project').resourceId, state.resourceId)
})


test('resource listings reuse unchanged summaries and refresh after edits from another instance', t => {
  const { store, create } = fixture(t)
  const state = change(store, 'a', [wheel('joy', 2)])
  const first = store.listResources()
  const readResource = store.resource.bind(store)
  let reads = 0
  store.resource = id => { reads += 1; return readResource(id) }
  assert.deepEqual(store.listResources(), first)
  assert.equal(reads, 0)
  const second = create()
  second.change('a', 'project', { expectedRevision: state.revision, automatic: true })
  assert.equal(store.listResources()[0].automatic, true)
  assert.equal(reads, 1)
})


test('unchanged automatic entries keep their clock even when an assessment omits timestamps', t => {
  const { store, time } = fixture(t)
  store.change('a', 'project', { expectedRevision: 0, moods: [wheel('sad', 3, { reason: 'same incident' })] }, 'event')
  time(4 * 3600000)
  const state = store.read('a', 'project')
  assert.equal(state.moods[0].intensity, 2)
  store.change('a', 'project', { expectedRevision: state.revision, moods: [wheel('sad', 2, { reason: 'same incident' }), wheel('joy', 3, { reason: 'another event' })] }, 'event')
  assert.equal(store.exportResource('a').record.slots.global.moods[0].updatedAt, 0)
  time(8 * 3600000)
  assert.equal(store.read('a', 'project').moods[0].intensity, 1)
})


test('editing another wheel item across a decay boundary leaves the unchanged item aging', t => {
  const { store, time } = fixture(t)
  change(store, 'a', [wheel('joy', 3)])
  time(4 * 3600000 - 1)
  const displayed = store.read('a', 'project')
  assert.equal(displayed.moods[0].intensity, 2)
  time(4 * 3600000 + 1)
  const updated = store.change('a', 'project', { expectedRevision: displayed.revision,
    moods: [{ ...displayed.moods[0], edited: false }, wheel('interest', 3, { edited: true })] })
  assert.equal(updated.moods.find(mood => mood.family === 'joy').intensity, 1)
  assert.equal(updated.moods.find(mood => mood.family === 'joy').updatedAt, 0)
  assert.equal(updated.moods.find(mood => mood.family === 'interest').intensity, 3)
  time(12 * 3600000)
  assert.equal(store.read('a', 'project').moods.some(mood => mood.family === 'joy'), false)
})

test('actively selecting the original wheel strength after decay starts that item afresh', t => {
  const { store, time } = fixture(t)
  change(store, 'a', [wheel('joy', 3), wheel('interest', 3)])
  time(4 * 3600000)
  const displayed = store.read('a', 'project')
  assert.equal(displayed.moods.find(mood => mood.family === 'joy').intensity, 2)
  const updated = store.change('a', 'project', { expectedRevision: displayed.revision,
    moods: displayed.moods.map(mood => mood.family === 'joy' ? { ...mood, intensity: 3, edited: true } : { ...mood, edited: false }) })
  assert.equal(updated.moods.find(mood => mood.family === 'joy').intensity, 3)
  assert.equal(updated.moods.find(mood => mood.family === 'joy').updatedAt, 4 * 3600000)
  time(8 * 3600000)
  const later = store.read('a', 'project')
  assert.equal(later.moods.find(mood => mood.family === 'joy').intensity, 2)
  assert.equal(later.moods.find(mood => mood.family === 'interest').intensity, 1)
  assert.equal(store.exportResource('a').record.slots.global.moods.some(mood => Object.hasOwn(mood, 'edited')), false)
})

test('event feelings are shared across sessions and exported without old contexts or private backups', t => {
  const { store, create } = fixture(t)
  store.change('a', 'first-session', { expectedRevision: 0, moods: [wheel('fear', 2, { reason: 'a private incident' })] }, 'event')
  assert.deepEqual(create().read('a', 'different-session').moods, store.read('a', 'first-session').moods)
  const snapshot = store.exportResource('a', 'first-session')
  assert.equal(Object.hasOwn(snapshot, 'context'), false)
  assert.deepEqual(Object.keys(snapshot.record.slots), ['global'])
  assert.equal(Object.hasOwn(snapshot.record, 'legacySlots'), false)
})

test('migration never revives an event superseded by a newer global clear and retains the original backup', t => {
  const { store, dir } = fixture(t)
  const scope = createHash('sha256').update('old-work-directory').digest('hex')
  const old = { revision: 4, automatic: true, reviewed: {}, slots: {
    [scope]: { revision: 2, moods: [{ feeling: 'worried', intensity: 3, reason: 'cleared incident', source: 'event', updatedAt: 10 }] },
    global: { revision: 4, moods: [] },
  } }
  mkdirSync(join(dir, 'moods'), { recursive: true })
  writeFileSync(store.file('legacy'), JSON.stringify(old))
  assert.deepEqual(store.raw('legacy'), [])
  assert.deepEqual(store.record('legacy').legacySlots, old.slots)
  change(store, 'legacy', [wheel('joy', 1)])
  assert.deepEqual(store.record('legacy').legacySlots, old.slots)
  assert.equal(Object.hasOwn(store.exportResource('legacy').record, 'legacySlots'), false)
})

test('replacement restores original clocks atomically with CAS and persists a recovery token without another experience', t => {
  const { store, time } = fixture(t), experiences = []
  store.experiences = { add: row => experiences.push(row) }
  const first = change(store, 'a', [wheel('joy', 3)])
  const saved = store.raw('a')
  saved[0].reason = 'snapshot copy'
  assert.equal(store.raw('a')[0].reason, '')
  const original = store.raw('a')
  time(4 * 3600000)
  const second = change(store, 'a', [wheel('fear', 2)])
  assert.throws(() => store.replaceMoods('a', 'other', original, first.revision, 'stale'), { code: 'MOOD_REVISION_CONFLICT' })
  const restored = store.replaceMoods('a', 'other', original, second.revision, 'undo-1')
  assert.equal(restored.mood.updatedAt, 0)
  assert.equal(restored.mood.intensity, 2)
  assert.deepEqual(store.raw('a'), original)
  assert.equal(store.record('a').lastExperienceToken, 'undo-1')
  assert.equal(experiences.length, 2)
  assert.deepEqual(experiences[1].before, original)
  assert.equal(experiences[1].after[0].family, 'fear')
  assert.equal(experiences[1].status, 'applied')
  const current = store.read('a', 'other')
  assert.throws(() => store.replaceMoods('a', 'other', [{ ...original[0], updatedAt: -1 }], current.revision), TypeError)
  assert.deepEqual(store.read('a', 'other'), current)
})

test('an import receipt failure after binding leaves its committed resource usable', t => {
  const { store } = fixture(t)
  change(store, 'source', [wheel('joy', 2)])
  const resource = store.exportResource('source'), previous = store.read('target', 'session')
  store.experiences = { add() { throw new Error('Receipt unavailable') } }
  assert.throws(() => store.importResource('target', 'session', { expectedRevision: previous.revision, resource }), /Receipt unavailable/)
  const imported = store.read('target', 'session')
  assert.notEqual(imported.resourceId, previous.resourceId)
  assert.equal(imported.mood.family, 'joy')
})
