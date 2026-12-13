import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createMoodTimeline } from './helpers/mood-timeline.mjs'

const judge = input => {
  const text = input.user.join('\n')
  if (text === '把标题列出来。') return { moods: null }
  if (/缓存.*已经澄清/.test(text)) return { resolution: 'current', mood: { feeling: 'relieved', intensity: 2, reason: '缓存失败的原因已澄清，仍需完成验证。' } }
  if (/缓存.*已经修复/.test(text)) return { resolution: 'current', mood: null }
  if (input.eventKind === 'repair-or-clarification') return { mood: null }
  return { mood: { feeling: 'concerned', intensity: 4, reason: '缓存检查失败，协作目标尚未完成。' } }
}
function fixture(t, assessment = judge) {
  const dir = mkdtempSync(join(tmpdir(), 'mood-timeline-'))
  const f = createMoodTimeline(dir, assessment)
  t.after(() => { f.dispose(); rmSync(dir, { recursive: true, force: true }) })
  return f
}

test('ordinary discouragement and a shared small gift reach assessment without keyword triggers', async t => {
  const discouragement = '事情一直停在原地，我快没有继续做下去的劲了。'
  const sharedGift = '我带了两块小蛋糕，留了一块给你，我们一起歇会儿。'
  const f = fixture(t, input => ({ moods: input.user[0] === discouragement
    ? [{ family: 'sad', intensity: 2, reason: '共同目标停滞，需要重新找到推进的办法。' }]
    : [...input.currentMoods, { family: 'joy', intensity: 2, reason: '对方把小蛋糕分给我，邀请一起休息。' }] }))
  await f.turn(discouragement)
  assert.deepEqual(f.read().moods.map(mood => mood.family), ['sad'])
  await f.turn(sharedGift)
  assert.deepEqual(f.calls.map(call => call.input.user[0]), [discouragement, sharedGift])
  assert.deepEqual(f.read().moods.map(mood => mood.family), ['sad', 'joy'])
  assert.ok(f.calls.every(call => call.input.eventKind === 'new-event'))
  assert.deepEqual(f.errors, [])
})

test('a repair without current event feelings can create an ordinary relief response', async t => {
  const f = fixture(t, () => ({ moods: [{ family: 'joy', intensity: 1, reason: '共同使用的检查工具已恢复，可以继续推进。' }] }))
  await f.turn('检查工具的问题已经修复。')
  assert.equal(f.calls.length, 1)
  assert.equal(f.calls[0].input.eventKind, 'new-event')
  assert.deepEqual(f.calls[0].input.currentMoods, [])
  assert.equal(f.read().mood.family, 'joy')
  assert.deepEqual(f.errors, [])
})

test('ordinary no-change assessments keep duplicate suppression and the four-per-hour budget', async t => {
  const f = fixture(t, () => ({ moods: null }))
  const revision = f.read().revision
  await f.turn('请把标题按顺序列出来。')
  await f.turn('请把标题按顺序列出来。')
  assert.equal(f.calls.length, 1)
  for (const text of ['再列出各节的页数。', '把第二个标题移到最前面。', '保留原来的标点。', '再加上一个空行。']) await f.turn(text)
  assert.equal(f.calls.length, 4)
  assert.equal(f.read().revision, revision)
  assert.equal(f.read().mood, null)
  f.tick(3600001)
  await f.turn('再加上一个空行。')
  assert.equal(f.calls.length, 5)
  assert.deepEqual(f.errors, [])
})

test('neutral, failed retry, unrelated repair, clarification, idle, repair and manual override follow one grounded trajectory', async t => {
  const f = fixture(t)
  const initial = f.read()
  await f.turn('把标题列出来。')
  assert.equal(f.calls.length, 1)
  assert.equal(f.read().mood, null)
  assert.equal(f.read().revision, initial.revision, 'a neutral assessment leaves the mood unchanged')
  await f.turn('检查缓存。', { failure: 'cache unreachable' })
  assert.equal(f.calls.length, 2)
  assert.equal(f.read().mood.feeling, 'concerned')
  await f.turn('再试一次缓存检查。', { failure: 'cache unreachable' })
  assert.equal(f.calls.length, 2, 'same tool failure does not buy another judgment')
  await f.turn('排版问题已经修复。')
  assert.equal(f.calls.length, 3)
  assert.equal(f.read().mood.feeling, 'concerned', 'unrelated repair keeps the cache mood')
  await f.turn('缓存检查的原因已经澄清，不是你的错。')
  assert.equal(f.calls.length, 4)
  assert.equal(f.read().mood.feeling, 'relieved')
  const disk = readFileSync(f.moods.file('p'), 'utf8')
  f.tick(4 * 3600000)
  assert.equal(f.read().mood.intensity, 1)
  assert.equal(readFileSync(f.moods.file('p'), 'utf8'), disk, 'idle decay never writes or invokes a model')
  assert.equal(f.calls.length, 4)
  await f.turn('缓存问题已经修复。')
  assert.equal(f.calls.length, 5)
  assert.equal(f.read().mood, null)
  f.manual({ feeling: '平静、安定', intensity: 3, reason: '人工设定。' })
  await f.turn('缓存检查又失败了。', { failure: 'cache unreachable again' })
  await f.turn('缓存问题已经修复。')
  assert.equal(f.calls.length, 5)
  assert.equal(f.read().mood.source, 'manual')
  assert.equal(f.read().mood.feeling, '平静、安定')
  f.tick(24 * 3600000)
  assert.equal(f.read().mood, null)
  await f.turn('缓存检查再次失败。', { failure: 'cache unreachable after idle' })
  assert.equal(f.calls.length, 6)
  assert.equal(f.read().mood.source, 'event')
  assert.deepEqual(f.errors, [])
})

test('generic no-change answers and unconfirmed repairs cannot clear a current event mood', async t => {
  const f = fixture(t, input => input.user[0] === '缓存检查失败了。'
    ? { mood: { feeling: 'concerned', intensity: 3, reason: '缓存检查失败。' } }
    : { mood: null })
  await f.turn('缓存检查失败了。')
  await f.turn('问题已经修复。')
  assert.equal(f.read().mood.feeling, 'concerned')
  const calls = f.calls.length
  await f.turn('你以为问题解决了吗？')
  assert.equal(f.calls.length, calls + 1)
  assert.equal(f.calls.at(-1).input.eventKind, 'new-event', 'a hypothetical repair is assessed without resolution authority')
  assert.equal(f.read().mood.feeling, 'concerned')
})

test('an unrelated repair arriving during a failure judgment does not discard that failure', async t => {
  let enter, release
  const entered = new Promise(resolve => { enter = resolve }), blocked = new Promise(resolve => { release = resolve })
  const f = fixture(t, async input => {
    if (input.eventKind === 'new-event') { enter(); await blocked }
    return judge(input)
  })
  const failure = f.turn('缓存检查失败了。', { failure: 'cache unreachable' })
  await entered
  const unrelated = f.turn('排版问题已经修复。')
  release()
  await Promise.all([failure, unrelated])
  assert.equal(f.calls.length, 2)
  assert.equal(f.calls[1].input.currentMood.feeling, 'concerned')
  assert.equal(f.calls[1].input.eventKind, 'repair-or-clarification')
  assert.equal(f.read().mood.feeling, 'concerned')
  await f.turn('排版问题已经修复。')
  assert.equal(f.calls.length, 2, 'queued repairs reserve their eventual resolve identity, not their initial moodless identity')
  assert.deepEqual(f.errors, [])
})

test('automatic assessments carry all event feelings and reappraise only the resolved cause', async t => {
  const failure = { family: 'fear', variant: 'graded', intensity: 2, reason: '缓存检查失败。' }
  const thanks = { family: 'joy', variant: 'graded', intensity: 1, reason: '共同完成另一项检查。' }
  const f = fixture(t, input => input.eventKind === 'new-event' ? { moods: [failure, thanks] }
    : { resolution: 'current', moods: input.currentMoods.filter(mood => mood.family !== 'fear') })
  await f.turn('缓存检查失败了，谢谢你完成另一项检查。')
  assert.deepEqual(f.read().moods.map(mood => mood.family), ['fear', 'joy'])
  assert.ok(f.read().moods.every(mood => mood.source === 'event'))
  const joyStarted = f.read().moods.find(mood => mood.family === 'joy').updatedAt
  f.tick(2 * 3600000)
  await f.turn('缓存问题已经修复。')
  assert.equal(f.calls[1].input.currentMoods.length, 2)
  assert.match(f.calls[0].system, /Feelings can coexist/)
  assert.deepEqual(f.read().moods.map(mood => mood.family), ['joy'])
  assert.equal(f.read().moods[0].updatedAt, joyStarted, 'reappraising one cause does not renew an unrelated feeling')
  f.moods.change('p', 's', { expectedRevision: f.read().revision, moods: [
    { family: 'anger', variant: 'unfair', intensity: 2, reason: '' },
    { family: 'interest', variant: 'graded', intensity: 3, reason: '' },
  ] })
  await f.turn('缓存检查又失败了。')
  assert.equal(f.calls.length, 2, 'any active manual feeling keeps automatic evaluation from overriding the set')
  assert.ok(f.read().moods.filter(mood => mood.source === 'manual').length === 2)
  assert.deepEqual(f.errors, [])
})

test('late automatic results cannot survive switching away and back or an explicit clear', async t => {
  for (const action of ['rebind', 'resource-rebind', 'clear']) {
    let enter, release
    const entered = new Promise(resolve => { enter = resolve }), wait = new Promise(resolve => { release = resolve })
    const f = fixture(t, async () => { enter(); await wait; return { moods: [
      { family: 'fear', variant: 'graded', intensity: 3, reason: '已经失效的判断。' },
    ] } })
    const pending = f.turn('检查失败了。')
    await entered
    if (action === 'rebind') { f.bind('another'); f.bind('p') }
    else if (action === 'resource-rebind') {
      const original = f.read().resourceId, other = f.moods.read('another', 's').resourceId
      f.moods.bind('p', 's', { resourceId: other, expectedRevision: f.read().revision })
      f.moods.bind('p', 's', { resourceId: original, expectedRevision: f.read().revision })
    }
    else f.manual(null)
    release()
    await pending
    assert.equal(f.read().mood, null, action)
    assert.deepEqual(f.errors, [])
  }
})


test('an asynchronous assessment keeps an unchanged secondary feeling aging across a decay boundary', async t => {
  let enter, release
  const entered = new Promise(resolve => { enter = resolve }), blocked = new Promise(resolve => { release = resolve })
  let count = 0
  const f = fixture(t, async input => {
    if (++count === 1) return { moods: [
      { family: 'fear', intensity: 3, reason: '缓存检查失败。' },
      { family: 'joy', intensity: 3, reason: '另一项检查共同完成。' },
    ] }
    enter()
    await blocked
    return { resolution: 'current', moods: input.currentMoods.filter(mood => mood.family === 'joy') }
  })
  await f.turn('缓存检查失败了，谢谢完成另一项检查。')
  f.tick(4 * 3600000 - 1)
  const pending = f.turn('缓存问题已经修复。')
  await entered
  assert.equal(f.calls[1].input.currentMoods.find(mood => mood.family === 'joy').intensity, 2)
  f.tick(2)
  release()
  await pending
  assert.deepEqual(f.read().moods.map(mood => mood.family), ['joy'])
  assert.equal(f.read().moods[0].intensity, 1)
  assert.equal(f.read().moods[0].updatedAt, 0)
  f.tick(8 * 3600000)
  assert.equal(f.read().mood, null)
  assert.deepEqual(f.errors, [])
})

test('assessment preservation uses the actual supplied snapshot rather than model edit markers', async t => {
  let count = 0
  const f = fixture(t, input => {
    if (++count === 1) return { moods: [{ family: 'joy', intensity: 3, reason: '共同完成检查。' }] }
    const joy = input.currentMoods[0]
    return { moods: [{ ...joy, intensity: 3, edited: false }] }
  })
  await f.turn('谢谢你，共同完成检查了。')
  f.tick(4 * 3600000)
  assert.equal(f.read().moods[0].intensity, 2)
  await f.turn('谢谢你，另一项检查也完成了。')
  assert.equal(f.read().moods[0].intensity, 3)
  assert.equal(f.read().moods[0].updatedAt, 4 * 3600000)
  assert.deepEqual(f.errors, [])
})
