import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { API_V1 } from '../packages/identity.js'
import { CharacterStore } from '../packages/character/src/store.js'
import { PersonalityStore } from '../packages/personality/src/store.js'
import { createPersonalityApiHandler } from '../packages/personality/src/server.js'
import { moodApi } from '../packages/personality/src/mood-http.js'
import { secureTavernApi } from '../packages/tavern-loader/src/api-security.js'

function invoke(handler, method, path, body, type = 'application/json') {
  const req = Readable.from(body === undefined ? [] : [Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body))])
  Object.assign(req, { method, url: `${API_V1}/${path}`, socket: { remoteAddress: '127.0.0.1' },
    headers: { host: 'localhost', origin: 'http://localhost', 'content-type': type } })
  return new Promise((resolve, reject) => {
    const headers = {}
    handler(req, { setHeader: (key, value) => { headers[key] = value }, end(payload) {
      resolve({ status: this.statusCode, body: headers['Content-Type']?.includes('json') ? JSON.parse(payload) : payload })
    } }).catch(reject)
  })
}

test('personality library round trips original cards and binds native sessions independently of RP', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'tavern-personality-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const roles = new CharacterStore(dir)
  const role = roles.import({ spec: 'chara_card_v2', spec_version: '2.0', data: {
    name: 'Test', description: 'Test card', personality: 'Always asks why',
    extensions: { authorField: ['preserved'] },
  } })
  roles.select('native', { characterCardId: role.id })
  let running = false
  const host = () => secureTavernApi(createPersonalityApiHandler(new PersonalityStore(dir), { isRunning: () => running }))
  const api = host()
  const png = roles.png(role.id).bytes
  const imported = await invoke(api, 'POST', 'personalities/import?filename=sample.png', Buffer.from(png), 'image/png')
  assert.equal(imported.status, 201)
  const id = imported.body.personality.id
  assert.notEqual(id, role.id)
  assert.deepEqual((await invoke(api, 'GET', `personalities/${id}/json`)).body, role.source.raw)
  assert.deepEqual((await invoke(api, 'GET', 'personalities')).body.personalities.map(card => card.id), [id])
  assert.equal((await invoke(api, 'GET', `personalities/${role.id}`)).status, 404)
  assert.equal((await invoke(api, 'POST', 'personality-selection', { sessionId: 'native', personalityId: id })).body.personality.name, 'Test')
  const restarted = host()
  assert.equal((await invoke(restarted, 'GET', 'personality-selection?sessionId=native')).body.personalityId, id)
  assert.equal((await invoke(restarted, 'GET', 'personality-selection?sessionId=other')).body.personalityId, null)
  const edit = await invoke(restarted, 'PATCH', `personalities/${id}`, { personality: 'Prefers evidence' })
  assert.equal(edit.body.personality.data.personality, 'Prefers evidence')
  assert.deepEqual(edit.body.personality.source.raw.data.extensions, role.source.raw.data.extensions)
  running = true
  assert.equal((await invoke(restarted, 'POST', 'personality-selection', { sessionId: 'native', personalityId: null })).status, 409)
  assert.equal((await invoke(restarted, 'GET', 'personality-selection?sessionId=native')).body.personalityId, id)
  assert.equal((await invoke(restarted, 'DELETE', `personalities/${id}`)).status, 200)
  assert.equal((await invoke(host(), 'GET', 'personality-selection?sessionId=native')).body.personalityId, null)
  assert.equal(roles.selectedCharacter('native').character.data.personality, 'Always asks why')
})

test('binding shares the live mood, while standalone and card imports preserve independent timed copies', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'tavern-portable-mood-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  let now = Date.now()
  let cards, api, mood
  function restart() {
    cards = new PersonalityStore(dir, { now: () => now })
    api = createPersonalityApiHandler(cards)
    mood = moodApi(cards, cards.moods, () => {})
  }
  restart()
  const a = cards.create({ name: 'A' }).id, b = cards.create({ name: 'B' }).id
  const select = id => cards.select('work', { characterCardId: id })
  const current = () => invoke(mood, 'GET', 'personality-mood?sessionId=work')
  const post = (id, revision, patch) => invoke(mood, 'POST', 'personality-mood', {
    sessionId: 'work', personalityId: id, expectedRevision: revision, ...patch,
  })
  const exportOne = id => invoke(mood, 'GET', 'personality-mood?sessionId=work&export=1&personalityId=' + id)
  select(a)
  assert.equal((await current()).body.automatic, true)
  assert.equal((await current()).body.assessmentModel, null)
  const assessmentModel = { provider: 'offline', model: 'mood-judge' }
  const first = await post(a, (await current()).body.revision, { automatic: false, assessmentModel, moods: [
    { family: 'anger', variant: 'unfair', intensity: 3 }, { family: 'fear', variant: 'graded', intensity: 2 },
  ] })
  assert.equal(first.status, 200)
  assert.equal(first.body.moods.length, 2)
  assert.deepEqual(first.body.assessmentModel, assessmentModel)
  const saved = (await exportOne(a)).body
  const portableCards = await Promise.all(['json', 'png'].map(format => invoke(api, 'GET', 'personalities/' + a + '/' + format)))
  assert.ok(portableCards[0].body.data.extensions.dsh_tavern_mood)
  select(b)
  assert.equal((await exportOne(a)).status, 409)
  const blank = (await current()).body
  assert.deepEqual(blank.moods, [])
  assert.ok(blank.resources.some(row => row.id === first.body.resourceId))
  const shared = await post(b, blank.revision, { action: 'bind', resourceId: first.body.resourceId })
  assert.deepEqual(shared.body.moods, first.body.moods)
  assert.equal(shared.body.automatic, false)
  assert.deepEqual(shared.body.assessmentModel, assessmentModel)
  assert.deepEqual(shared.body.resources.find(row => row.id === first.body.resourceId).assessmentModel, assessmentModel)
  assert.equal((await invoke(mood, 'GET', 'personality-mood?sessionId=work&export=1&resourceId=' + blank.resourceId)).status, 409)
  assert.equal((await post(b, blank.revision, { moods: [] })).status, 409)
  assert.equal((await post(b, shared.body.revision, { moods: [] })).body.moods.length, 0)
  select(a)
  assert.equal((await current()).body.moods.length, 0)
  now += 4 * 60 * 60 * 1000
  select(b)
  const copy = await post(b, (await current()).body.revision, { action: 'import', resource: saved })
  assert.equal(copy.status, 200)
  assert.notEqual(copy.body.resourceId, first.body.resourceId)
  assert.equal(copy.body.automatic, false)
  assert.deepEqual(copy.body.assessmentModel, assessmentModel)
  assert.deepEqual(copy.body.moods.map(m => m.intensity).sort(), [1, 2])
  for (const portable of portableCards) {
    const imported = await invoke(api, 'POST', 'personalities/import', portable.body)
    assert.equal(imported.status, 201)
    select(imported.body.personality.id)
    const fresh = (await current()).body
    assert.deepEqual(fresh.moods, copy.body.moods)
    assert.equal(fresh.automatic, false)
    assert.deepEqual(fresh.assessmentModel, assessmentModel)
    assert.notEqual(fresh.resourceId, copy.body.resourceId)
    assert.equal((await post(imported.body.personality.id, fresh.revision, { moods: [] })).status, 200)
  }
  const count = cards.list().length
  portableCards[0].body.data.extensions.dsh_tavern_mood = { invalid: true }
  assert.equal((await invoke(api, 'POST', 'personalities/import', portableCards[0].body)).status, 400)
  assert.equal(cards.list().length, count)
  select(b)
  restart()
  assert.equal((await current()).body.resourceId, copy.body.resourceId)
  assert.deepEqual((await current()).body.moods, copy.body.moods)
  now += 24 * 60 * 60 * 1000
  assert.deepEqual((await current()).body.moods, [])
})
