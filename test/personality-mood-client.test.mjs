import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { parseHTML } from 'linkedom'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { Simulate } from 'react-dom/test-utils'
import { PersonalityMood } from '../packages/client/src/personality-mood.js'
import { PersonalityStore } from '../packages/personality/src/store.js'
import { moodApi } from '../packages/personality/src/mood-http.js'
import { getClientUiSettings, setClientUiSettings } from '../packages/client/src/i18n.js'
import { CLIENT_REFRESH_EVENT } from '../packages/identity.js'

const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done }); return { promise, resolve } }
const flush = () => new Promise(resolve => setImmediate(resolve))
async function fixture(t, { loadModels } = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'mood-client-'))
  let time = 100000
  const cards = new PersonalityStore(directory, { now: () => time })
  const a = cards.create({ name: 'Same name' }).id, b = cards.create({ name: 'Same name' }).id
  const moods = cards.moods
  cards.select('work', { characterCardId: a }); moods.read(a, 'work'); moods.read(b, 'work')
  const saved = Object.fromEntries(['window', 'document', 'Event', 'fetch', 'getComputedStyle', 'IS_REACT_ACT_ENVIRONMENT', 'setTimeout', 'clearTimeout'].map(key => [key, globalThis[key]]))
  const settings = getClientUiSettings(), createUrl = URL.createObjectURL, revokeUrl = URL.revokeObjectURL
  const { window, document } = parseHTML('<html><body><div id="root"></div></body></html>')
  Object.assign(globalThis, { window, document, Event: window.Event, getComputedStyle: () => ({ display: 'block' }), IS_REACT_ACT_ENVIRONMENT: true })
  setClientUiSettings({ locale: 'en' }, { announce: false })
  const timers = new Map(); let nextTimer = 0, intercept = null
  globalThis.setTimeout = (fn, delay, ...args) => delay === 3000 ? (timers.set(++nextTimer, () => fn(...args)), nextTimer) : saved.setTimeout(fn, delay, ...args)
  globalThis.clearTimeout = id => { if (!timers.delete(id)) saved.clearTimeout(id) }
  const requests = [], downloads = []
  URL.createObjectURL = blob => { downloads.push(blob); return 'blob:test-mood' }
  URL.revokeObjectURL = () => {}
  const api = moodApi(cards, moods, () => window.dispatchEvent(new window.Event(CLIENT_REFRESH_EVENT)))
  async function request(url, options = {}) {
    const req = Readable.from(options.body ? [Buffer.from(options.body)] : [])
    Object.assign(req, { method: options.method ?? 'GET', url })
    let response
    await api(req, { setHeader() {}, end(data) { response = new Response(data, { status: this.statusCode }) } })
    return response
  }
  globalThis.fetch = (url, options = {}) => { requests.push({ url, ...options }); return intercept ? intercept(url, options, () => request(url, options)) : request(url, options) }
  const root = createRoot(document.getElementById('root'))
  const perform = async action => act(async () => { action(); await flush(); await flush() })
  const render = id => perform(() => { cards.select('work', { characterCardId: id }); root.render(h(PersonalityMood, { sessionId: 'work', personalityId: id, loadModels })) })
  t.after(async () => {
    await act(() => root.unmount()); timers.clear()
    setClientUiSettings(settings, { announce: false }); URL.createObjectURL = createUrl; URL.revokeObjectURL = revokeUrl
    for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value }
    rmSync(directory, { recursive: true, force: true })
  })
  const button = label => [...document.querySelectorAll('button')].find(item => item.textContent === label)
  const choose = async label => perform(() => Simulate.change([...document.querySelectorAll('input[type=radio]')].find(item => item.getAttribute('aria-label') === label)))
  return { a, b, cards, moods, document, render, perform, requests, downloads, button, choose, timers,
    intercept: fn => { intercept = fn }, time: now => { time = now }, now: () => time,
    tick: () => perform(() => { const pending = [...timers.values()]; timers.clear(); pending.forEach(fn => fn()) }) }
}

test('Mood tab persists independent wheel entries through HTTP, names duplicate resources, and imports portable copies', async t => {
  const f = await fixture(t)
  await f.render(f.a)
  const selectResource = () => [...f.document.querySelectorAll('select')].find(input => input.parentNode.textContent.includes('Default mood resource'))
  const labels = [...selectResource().querySelectorAll('option')].map(item => item.textContent)
  assert.equal(new Set(labels).size, 2)
  assert.ok(labels.every(label => label.includes('…')))
  await f.choose('Furious · Strong')
  const rawAnger = () => f.moods.record(f.a).slots.global.moods.find(mood => mood.family === 'anger')
  const originalTime = rawAnger().updatedAt
  f.time(f.now() + 4 * 60 * 60 * 1000)
  await f.choose('Afraid · Noticeable')
  assert.equal(rawAnger().updatedAt, originalTime)
  assert.equal(f.moods.read(f.a, 'work').moods.find(mood => mood.family === 'anger').intensity, 2)
  await f.choose('Furious · Strong')
  assert.equal(rawAnger().updatedAt, f.now())
  assert.equal(rawAnger().intensity, 3)
  const nuance = [...f.document.querySelectorAll('select')].find(input => input.parentNode.textContent.includes('Choose wording'))
  await f.perform(() => Simulate.change(nuance, { target: { value: 'unfair' } }))
  assert.equal(f.moods.read(f.a, 'work').moods.find(mood => mood.family === 'anger').intensity, 3)
  assert.equal(f.moods.read(f.a, 'work').moods.find(mood => mood.family === 'anger').variant, 'unfair')
  const fearTime = f.moods.record(f.a).slots.global.moods.find(mood => mood.family === 'fear').updatedAt
  f.time(f.now() + 1000)
  await f.choose('Indignant · Strong')
  assert.equal(rawAnger().updatedAt, f.now())
  assert.equal(rawAnger().intensity, 3)
  assert.equal(f.moods.record(f.a).slots.global.moods.find(mood => mood.family === 'fear').updatedAt, fearTime)
  const reason = f.document.querySelector('.dtv-mood-wheel-row textarea')
  await f.perform(() => Simulate.change(reason, { target: { value: 'A concrete unfair act' } }))
  await f.perform(() => Simulate.click(f.button('Save entry reason')))
  assert.equal(rawAnger().reason, 'A concrete unfair act')
  const legacyInput = [...f.document.querySelectorAll('label')].find(label => label.textContent.startsWith('Feeling')).querySelector('input')
  const freeArea = [...f.document.querySelectorAll('details')].find(item => item.querySelector('summary')?.textContent === 'Free-form moods')
  await f.perform(() => Simulate.change(legacyInput, { target: { value: 'watchful' } }))
  await f.perform(() => Simulate.change(freeArea.querySelector('textarea'), { target: { value: 'Keep the original free-form editor' } }))
  await f.perform(() => Simulate.click(f.button('Save mood')))
  assert.equal(f.moods.read(f.a, 'work').moods.length, 3)
  await f.perform(() => Simulate.click(f.document.querySelector('button[aria-label="Clear Fear"]')))
  assert.deepEqual(f.moods.read(f.a, 'work').moods.map(mood => mood.family ?? mood.feeling).sort(), ['anger', 'watchful'])
  await f.perform(() => Simulate.click(f.button('Download standalone JSON')))
  assert.equal(f.downloads.length, 1)
  const exportedText = await f.downloads[0].text(), exported = JSON.parse(exportedText)
  assert.equal(exported.format, 'dsh-tavern-mood')
  assert.equal(exportedText.includes('\n'), false)
  const exportRequest = f.requests.find(request => request.url.includes('&export=1'))
  assert.ok(exportRequest.url.includes('personalityId=' + f.a))
  assert.ok(exportRequest.url.includes('resourceId=' + f.moods.read(f.a, 'work').resourceId))
  assert.ok(exportRequest.url.includes('expectedRevision='))
  const nameInput = [...f.document.querySelectorAll('label')].find(label => label.textContent.startsWith('Copy name')).querySelector('input')
  await f.perform(() => Simulate.change(nameInput, { target: { value: 'Independent snapshot' } }))
  const oldResource = f.moods.read(f.a, 'work').resourceId
  const file = new File([' '.repeat(1100000) + exportedText], 'large-mood.json', { type: 'application/json' })
  await f.perform(() => Simulate.change(f.document.querySelector('input[type=file]'), { target: { files: [file], value: '' } }))
  assert.notEqual(f.moods.read(f.a, 'work').resourceId, oldResource)
  assert.equal(f.moods.read(f.a, 'work').resourceName, 'Independent snapshot')
  const beforeB = f.moods.read(f.b, 'work')
  await f.perform(() => Simulate.change(selectResource(), { target: { value: beforeB.resourceId } }))
  assert.equal(f.moods.read(f.a, 'work').resourceId, beforeB.resourceId)
  await f.choose('Joyful · Noticeable')
  assert.equal(f.moods.read(f.b, 'work').moods[0].family, 'joy')
})

test('notification reads dropped during a write still schedule the next decay refresh', async t => {
  const f = await fixture(t); await f.render(f.a)
  const gate = deferred(); let held = false
  f.intercept(async (url, options, run) => { const result = await run(); if (options.method === 'POST' && !held) { held = true; await gate.promise } return result })
  await f.choose('Afraid · Noticeable')
  assert.equal(held, true)
  assert.ok(f.timers.size > 0)
  await f.perform(() => gate.resolve())
  const reads = f.requests.filter(request => !request.method).length
  await f.tick()
  assert.ok(f.requests.filter(request => !request.method).length > reads)
})

test('Mood automatic controls precede the wheel and persist an explicit model or follow-session default', async t => {
  const model = { provider: 'native', model: 'mood-judge' }
  const f = await fixture(t, { loadModels: async () => ({ ok: true, value: { groups: [{ id: model.provider, name: 'Native provider', models: [{ id: model.model, name: 'Mood judge' }] }], failures: [] } }) })
  await f.render(f.a)
  const checkbox = () => f.document.querySelector('input[type=checkbox]')
  const select = () => [...f.document.querySelectorAll('select')].find(input => input.parentNode.textContent.startsWith('Mood judging model'))
  const controls = [...f.document.querySelectorAll('input, select')]
  assert.equal(controls[0], checkbox())
  assert.equal(controls[1], select())
  assert.match(checkbox().parentNode.textContent, /\(uses extra tokens\)/)
  assert.equal(select().value, '')
  assert.equal(select().querySelector('option').textContent, 'Follow session model (default)')
  await f.perform(() => Simulate.change(checkbox(), { target: { checked: true } }))
  assert.equal(f.moods.read(f.a, 'work').automatic, true)
  await f.perform(() => Simulate.change(select(), { target: { value: JSON.stringify(model) } }))
  assert.deepEqual(f.moods.read(f.a, 'work').assessmentModel, model)
  assert.equal(select().value, JSON.stringify(model))
  await f.perform(() => Simulate.change(select(), { target: { value: '' } }))
  assert.equal(f.moods.read(f.a, 'work').assessmentModel, null)
  assert.equal(f.moods.read(f.a, 'work').automatic, true)
  assert.deepEqual(f.requests.filter(request => request.body && Object.hasOwn(JSON.parse(request.body), 'assessmentModel')).map(request => JSON.parse(request.body).assessmentModel), [model, null])
})

for (const phase of ['read', 'write', 'import', 'download']) test(`late ${phase} completion cannot publish or import into the next selected card`, async t => {
  const f = await fixture(t), gate = deferred(); let held = false
  const artifact = f.moods.exportResource(f.a, 'work')
  if (phase === 'read') f.intercept(async (url, options, run) => { const response = await run(); if (!options.method && url.includes('personalityId=' + f.a) && !held) { held = true; await gate.promise } return response })
  await f.render(f.a)
  if (phase === 'write') {
    f.intercept(async (url, options, run) => { const response = await run(); if (options.method === 'POST' && !held) { held = true; await gate.promise } return response })
    await f.choose('Afraid · Noticeable')
  } else if (phase === 'import') {
    const file = { size: 20, text: async () => { held = true; await gate.promise; return JSON.stringify(artifact) } }
    await f.perform(() => Simulate.change(f.document.querySelector('input[type=file]'), { target: { files: [file], value: '' } }))
  } else if (phase === 'download') {
    f.intercept(async (url, options, run) => { const response = await run(); if (url.includes('&export=1') && !held) { held = true; await gate.promise } return response })
    await f.perform(() => Simulate.click(f.button('Download standalone JSON')))
  }
  assert.equal(held, true)
  await f.render(f.b)
  const before = f.moods.read(f.b, 'work')
  await f.perform(() => gate.resolve())
  assert.equal([...f.document.querySelectorAll('select')].find(input => input.parentNode.textContent.includes('Default mood resource')).value, before.resourceId)
  assert.equal(f.document.querySelector('[role=alert]'), null)
  assert.equal(f.moods.read(f.b, 'work').resourceId, before.resourceId)
  assert.equal(f.moods.read(f.b, 'work').moods.length, 0)
  assert.equal(f.downloads.length, 0)
  if (phase === 'import') assert.equal(f.requests.filter(request => request.body && JSON.parse(request.body).action === 'import').length, 0)
})
