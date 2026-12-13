import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { PersonalityMood } from '../packages/personality/src/mood.js'
import { installMoodHost } from '../packages/personality/src/mood-host.js'

function fixture(t, judge) {
  const directory = mkdtempSync(join(tmpdir(), 'shared-mood-host-'))
  const moods = new PersonalityMood(directory, { now: () => 100 })
  const a = moods.read('a', 's')
  moods.bind('b', 't', { resourceId: a.resourceId, expectedRevision: 0 })
  const experiences = [], calls = [], errors = [], effects = []
  moods.experiences = { add: row => experiences.push(structuredClone(row)) }
  let handler, turnNumber = 0
  const selected = { s: 'a', t: 'b' }, sessions = new Map()
  const llm = { async *stream(request) {
    const input = JSON.parse(request.messages[0].content[0].text)
    calls.push(input)
    const answer = await judge(input)
    yield { type: 'block-end', block: { type: 'text', text: JSON.stringify(answer) } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  } }
  const host = installMoodHost({ effect: fn => effects.push(fn()), get: () => llm, on: (_, fn) => { handler = fn } }, {
    cards: { selection: id => ({ characterCardId: selected[id] }), bindingLease: (sessionId, id) => () => selected[sessionId] === id,
      get: () => ({ data: { personality: 'Careful and collaborative.', description: '' } }) },
    moods, nativeLease: () => () => true, notify() {}, report: e => errors.push(e),
  })
  t.after(() => { for (const effect of effects) effect?.(); rmSync(directory, { recursive: true, force: true }) })
  const turn = (sessionId, text, { kind = 'user', completed = true } = {}) => {
    if (!sessions.has(sessionId)) {
      const events = []
      sessions.set(sessionId, { id: sessionId, header: { id: sessionId, createdAt: 0 }, inheritedEventCount: 0, snapshotEvents: () => events })
    }
    const session = sessions.get(sessionId), events = session.snapshotEvents(), number = ++turnNumber
    const add = (type, data) => { const row = { type, data, seq: events.length + 1 }; events.push(row); handler(session, row) }
    add('turn/start', { turn: number })
    add('request/header', { header: { config: { provider: 'offline', model: 'test' } } })
    add('user/message', { message: { source: { kind }, content: [{ type: 'text', text }] } })
    add('assistant/message', { turn: number, message: { content: [{ type: 'text', text: 'Completed the requested step.' }] } })
    add('turn/end', { turn: number, reason: { kind: completed ? 'completed' : 'aborted' } })
  }
  return { moods, host, turn, calls, errors, experiences }
}
const feeling = (family, reason) => ({ family, intensity: 2, reason })

test('overlapping sessions bound to one resource serialize and assess the latest shared state', async t => {
  let entered, release
  const ready = new Promise(resolve => { entered = resolve }), blocked = new Promise(resolve => { release = resolve })
  const f = fixture(t, async input => {
    if (input.user[0] === 'First event') { entered(); await blocked; return { moods: [feeling('joy', 'First event')] } }
    return { moods: [...input.currentMoods, feeling('interest', 'Second event')] }
  })
  f.turn('s', 'First event')
  await ready
  f.turn('t', 'Second event')
  assert.equal(f.calls.length, 1)
  release()
  await f.host.idle()
  assert.equal(f.calls.length, 2)
  assert.equal(f.calls[1].currentMoods[0].family, 'joy')
  assert.ok(!JSON.stringify(f.calls[1]).includes('First event'))
  assert.equal(f.moods.read('a','s').moods[0].reason,'First event')
  assert.equal(f.moods.assessmentMoods('a','s',f.moods.read('a','s').moods)[0].reason,'First event')
  assert.deepEqual(f.moods.read('a', 'unrelated-session').moods.map(row => row.family), ['joy', 'interest'])
  assert.deepEqual(f.moods.read('b', 't').moods, f.moods.read('a', 's').moods)
  const applied = f.experiences.filter(row => row.status === 'applied')
  assert.deepEqual(applied.map(row => row.sessionId), ['s', 't'])
  assert.equal(applied[0].resourceId, applied[1].resourceId)
  assert.equal(applied[1].before[0].family, 'joy')
  assert.deepEqual(applied.map(row => row.refs[0].sessionId), ['s', 't'])
  assert.deepEqual(f.errors, [])
})

test('manual changes invalidate an in-flight result and the skip retains its original source reference', async t => {
  let entered, release
  const ready = new Promise(resolve => { entered = resolve }), blocked = new Promise(resolve => { release = resolve })
  const f = fixture(t, async () => { entered(); await blocked; return { moods: [feeling('fear', 'Late event')] } })
  f.turn('s', 'An event awaiting judgment')
  await ready
  const state = f.moods.read('b', 't')
  f.moods.change('b', 't', { expectedRevision: state.revision, moods: [feeling('joy', '')] })
  release()
  await f.host.idle()
  assert.equal(f.moods.read('a', 's').mood.family, 'joy')
  const skipped = f.experiences.find(row => row.status === 'skipped')
  assert.equal(skipped.reason, 'selection-or-revision-changed')
  assert.equal(skipped.refs[0].kind, 'original')
  assert.equal(skipped.refs[0].sessionId, 's')
  assert.deepEqual(f.errors, [])
})

test('unchanged, failed, disabled and non-human judgments leave distinct verifiable diagnostics', async t => {
  const f = fixture(t, input => {
    if (input.user[0] === 'Failure') throw Object.assign(new Error('Provider unavailable'), { code: 'TEST_PROVIDER' })
    return { moods: null }
  })
  f.turn('s', 'Routine event')
  await f.host.idle()
  f.turn('s', 'Failure')
  await f.host.idle()
  f.turn('s', 'Background event', { kind: 'system' })
  await f.host.idle()
  const state = f.moods.read('a', 's')
  f.moods.change('a', 's', { automatic: false, expectedRevision: state.revision })
  f.turn('s', 'Disabled event')
  await f.host.idle()
  assert.deepEqual(f.experiences.filter(row => row.source === 'event').map(row => [row.status, row.reason]), [
    ['unchanged', 'no-meaningful-change'], ['failed', 'assessment-failed'],
    ['skipped', 'no-completed-human-turn'], ['skipped', 'automatic-disabled'],
  ])
  const failure = f.experiences.find(row => row.status === 'failed')
  assert.equal(failure.diagnostic.code, 'TEST_PROVIDER')
  assert.equal(failure.refs[0].kind, 'original')
  const background = f.experiences.find(row => row.reason === 'no-completed-human-turn')
  assert.equal(background.refs[0].kind, 'turn')
  assert.equal(typeof background.refs[0].textHash, 'string')
  assert.equal(f.calls.length, 2)
  assert.equal(f.errors.length, 1)
  assert.deepEqual(f.moods.raw('a'), [])
})
