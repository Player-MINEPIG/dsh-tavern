import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PersonalityStore } from '../packages/personality/src/store.js'
import { PersonalityEvolution } from '../packages/personality/src/evolution.js'
import { installEvolutionHost } from '../packages/personality/src/evolution-host.js'
import { TavernProfileLoader } from '../packages/tavern-loader/src/profile-loader.js'

const first = { before: 'I believed confident answers were enough.', after: 'Verify claims.', behavior: 'Offer a check.', boundary: 'When reviewing.', reason: 'A claim was disproved.' }
const empty = { after: '', behavior: '', boundary: '' }

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'growth-experience-'))
  t.after(() => rmSync(directory, { force: true, recursive: true }))
  const cards = new PersonalityStore(directory), id = cards.create().id
  let evolution = new PersonalityEvolution(cards.storageDir, cards)
  const entries = []
  const attach = () => { evolution.experiences = { add(value) { const entry = { id: `experience-${entries.length}`, ...structuredClone(value) }; entries.push(entry); return entry } } }
  attach()
  evolution.mutate(id, 'config', { operationId: 'config', expectedRevision: 0, enabled: true, assessmentInterval: 1 })
  let seq = 1
  const apply = (candidate = first, source = 'original') => {
    const origin = { kind: 'original', sessionId: 'source-session', sessionCreatedAt: 5, endSeq: seq++ }
    const evidence = source === 'original' ? origin : { kind: 'external', source, id: `source-${seq}`, version: 1, textHash: 'hash', origin }
    evolution.enqueue(id, origin)
    evolution.finish(id, evolution.record(id).revision, [origin], evidence, candidate)
    return entries.at(-1)
  }
  return { id, cards, entries, apply, get evolution() { return evolution }, restart() { evolution = new PersonalityEvolution(cards.storageDir, cards); attach(); return evolution } }
}

test('growth records automatic candidate and actual effect with real snapshots and source coordinates', t => {
  const f = fixture(t)
  const applied = f.apply(first, 'memory')
  assert.deepEqual(f.entries.map(entry => entry.status), ['candidate', 'applied'])
  assert.equal(f.entries[0].resolved, true)
  assert.equal(applied.type, 'growth')
  assert.equal(applied.personalityId, f.id)
  assert.equal(applied.sessionId, 'source-session')
  assert.equal(applied.refs[0].sessionId, 'source-session')
  assert.equal(applied.refs[0].origin.endSeq, 1)
  assert.deepEqual(applied.before, empty)
  assert.equal(applied.after.after, first.after)
  assert.equal(applied.effectRevision, f.evolution.current(f.id).revision)
  assert.deepEqual(f.evolution.previewExperience(applied).after, empty)
  f.apply(first)
  assert.equal(f.entries.at(-1).status, 'unchanged')
  f.apply(null)
  assert.equal(f.entries.at(-1).reason, 'no-grounded-change')
})

test('withdrawing and restoring one effect retains independent later fields, evidence and restart replay', t => {
  const f = fixture(t)
  f.apply()
  const second = f.apply({ ...first, after: 'State confidence honestly.', reason: 'A second correction.' })
  const third = f.apply({ ...first, after: second.after.after, behavior: 'Provide runnable steps.', reason: 'An independent behavior correction.' })
  const current = f.evolution.record(f.id), generation = current.generation
  const evidence = structuredClone(current.history[1].evidence)
  const preview = f.evolution.previewExperience(second)
  assert.equal(preview.blocked, undefined)
  assert.equal(preview.after.after, first.after)
  assert.equal(preview.after.behavior, third.after.behavior)
  const count = f.entries.length
  const withdrawn = f.evolution.applyExperience(second, false, preview.revision)
  assert.equal(f.entries.length, count, 'the experience store owns operation journaling')
  assert.equal(f.evolution.record(f.id).generation, generation + 1)
  assert.deepEqual(f.evolution.record(f.id).history[1].evidence, evidence)
  assert.equal(f.evolution.applyExperience(second, false, withdrawn.revision).revision, withdrawn.revision)
  f.restart()
  assert.equal(f.evolution.current(f.id).after, first.after)
  const restore = f.evolution.previewExperience(second, true)
  assert.equal(restore.after.after, second.after.after)
  assert.equal(restore.after.behavior, third.after.behavior)
  f.evolution.applyExperience(second, true, restore.revision)
  assert.equal(f.evolution.current(f.id).after, second.after.after)
  assert.equal(f.evolution.current(f.id).behavior, third.after.behavior)
  assert.equal(f.evolution.legacyExperiences(f.id).length, 3, 'operation history is not another personality effect')
})

test('overlapping edits, stale previews and explicit dependencies block without mutation', t => {
  const f = fixture(t), one = f.apply()
  const preview = f.evolution.previewExperience(one)
  f.apply({ ...first, after: 'A newer understanding.', reason: 'New independent evidence.' })
  const state = structuredClone(f.evolution.record(f.id))
  assert.equal(f.evolution.previewExperience(one).blocked, 'growth-field-changed')
  assert.throws(() => f.evolution.applyExperience(one, false, preview.revision), { code: 'EVOLUTION_CONFLICT' })
  assert.deepEqual(f.evolution.record(f.id), state)
  const latest = f.entries.at(-1)
  const data = structuredClone(state)
  data.history.push({ ...data.history.at(-1), revision: ++data.revision, dependsOn: [latest.effectRevision] })
  f.evolution.save(f.id, data)
  assert.equal(f.evolution.previewExperience(latest).blocked, 'growth-dependent-revision')
})

test('withdrawal invalidates in-flight judgments and does not make reviewed sources fresh', t => {
  const f = fixture(t), entry = f.apply(first, 'memory')
  const origin = { kind: 'original', sessionId: 'source-session', sessionCreatedAt: 5, endSeq: 2 }
  f.evolution.enqueue(f.id, origin)
  const revision = f.evolution.record(f.id).revision
  f.evolution.applyExperience(entry, false, revision)
  assert.equal(f.evolution.finish(f.id, revision, [origin], origin, first), false)
  assert.equal(f.entries.at(-1).reason, 'stale-growth-assessment')
  assert.equal(f.evolution.current(f.id), null)
  assert.equal(f.evolution.hasEvidence(f.id, entry.refs[0]), true)
  assert.equal(f.evolution.view(f.id).pendingCount, 0)
})

test('original evidence remains reviewed after withdrawal, a newer turn and restart', t => {
  const f = fixture(t), entry = f.apply()
  f.evolution.applyExperience(entry, false, f.evolution.record(f.id).revision)
  f.apply(null)
  f.restart()
  assert.equal(f.evolution.hasEvidence(f.id, entry.refs[0]), true)
  assert.equal(f.evolution.current(f.id), null)
})

test('legacy projection reconstructs true snapshots and remains stable without persisting synthetic reasons', t => {
  const f = fixture(t), applied = f.apply()
  const state = structuredClone(f.evolution.record(f.id))
  delete state.history[0].beforeState
  delete state.history[0].afterState
  f.evolution.save(f.id, state)
  const legacy = f.evolution.legacyExperiences(f.id)[0]
  assert.equal(legacy.id, `growth-${f.id}-${applied.effectRevision}`)
  assert.deepEqual(legacy.before, empty)
  assert.equal(legacy.after.after, first.after)
  assert.equal(legacy.refs[0].sessionId, 'source-session')
  assert.equal(f.evolution.previewExperience(legacy).blocked, undefined)
  assert.deepEqual(f.evolution.record(f.id), state)
})

test('withdrawing the first understanding clears live assembly even when compaction refresh was pinned', t => {
  const f = fixture(t), entry = f.apply()
  f.evolution.mutate(f.id, 'config', { expectedRevision: f.evolution.record(f.id).revision, operationId: 'pin', enabled: true, refreshMode: 'session-compaction' })
  const session = { id: 'source-session', header: {}, deriveMessages: () => [] }, agent = { id: session.id, session }
  f.cards.select(session.id, { characterCardId: f.id })
  const runtime = new TavernProfileLoader({ presetStore: {}, personalityStore: f.cards, personalityEvolution: f.evolution,
    sessionFor: () => session, selections: { get: () => ({ presetId: null, worldBookIds: [], character: {} }), ensureAgent() { return this.get() } } })
  const sections = () => runtime.forAssembleContext({ agent }).personalitySections
  assert.ok(sections().some(part => part.sources[0].field === 'evolution/after'))
  f.evolution.applyExperience(entry, false, f.evolution.record(f.id).revision)
  assert.equal(f.evolution.current(f.id), null)
  assert.equal(f.evolution.notice(f.id).kind, 'experience-withdraw')
  assert.equal(f.evolution.notice(f.id).after, '')
  assert.ok(!sections().some(part => part.sources[0].field.startsWith('evolution/')))
  f.evolution.applyExperience(entry, true, f.evolution.record(f.id).revision)
  assert.ok(sections().some(part => part.sources[0].field === 'evolution/after'))
})

test('assessment schema rejection and provider failure retain native source references in diagnostic experiences', async t => {
  for (const schema of [true, false]) {
    const f = fixture(t), events = [], session = { id: 'source-session', header: { id: 'source-session', createdAt: 5 }, snapshotEvents: () => events }
    f.cards.select(session.id, { characterCardId: f.id })
    let listener
    const llm = { async *stream() {
      if (!schema) throw Object.assign(new Error('provider unavailable'), { code: 'PROVIDER_OFFLINE' })
      yield { type: 'block-end', block: { type: 'text', text: JSON.stringify({ change: first }) } }
      yield { type: 'finish', reason: { kind: 'stop' } }
    } }
    const host = installEvolutionHost({ effect: run => t.after(run()), provide() {}, get: () => llm, on: (_, callback) => { listener = callback } },
      { cards: f.cards, evolution: f.evolution, nativeLease: () => () => true, notify() {}, report() {} })
    const emit = (type, data) => { const event = { type, data, seq: events.length }; events.push(event); listener(session, event) }
    emit('turn/start', { turn: 1 })
    emit('request/header', { header: { config: { provider: 'offline', model: 'test' } } })
    emit('user/message', { source: { kind: 'user' }, content: [{ type: 'text', text: 'Verify the claim first.' }] })
    emit('assistant/message', { turn: 1, message: { content: [{ type: 'text', text: 'I will check.' }] } })
    emit('turn/end', { turn: 1, reason: { kind: 'completed' } })
    await host.idle()
    assert.equal(f.entries.at(-1).status, schema ? 'rejected' : 'failed')
    assert.equal(f.entries.at(-1).refs[0].sessionId, session.id)
    assert.equal(f.entries.at(-1).refs[0].endSeq, events.length - 1)
    assert.equal(f.evolution.current(f.id), null)
  }
})

test('storage failure logs the failed candidate without claiming an applied revision', t => {
  const f = fixture(t), save = f.evolution.save.bind(f.evolution)
  f.evolution.save = (id, data) => { if (data.history.length) throw new Error('disk full'); save(id, data) }
  assert.throws(() => f.apply(), /disk full/)
  assert.deepEqual(f.entries.map(entry => entry.status), ['candidate', 'failed'])
  assert.equal(f.evolution.current(f.id), null)
})
