import test from 'node:test'
import assert from 'node:assert/strict'
import { parseHTML } from 'linkedom'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import { Simulate } from 'react-dom/test-utils'
import { PersonalityExperiences, registerExperienceView } from '../packages/client/src/personality-experiences.js'
import { experienceGroups } from '../packages/client/src/personality-experiences-model.js'
import { getClientUiSettings, setClientUiSettings } from '../packages/client/src/i18n.js'

const reference = { kind: 'turn', sessionId: 'room-A', sessionCreatedAt: 1, startSeq: 5, endSeq: 12 }
const row = { id: 'mood-1', at: 1796800000000, type: 'mood', personalityId: 'glass', personalityName: 'Glass', sessionId: 'room-A', status: 'applied', reason: 'Help was blocked by an unreadable image', before: [], after: [{ family: 'anger', intensity: 1, variant: 'blocked', reason: 'Could not read the image' }], refs: [reference], revoked: false, canUndo: true, operations: [], delivery: { sessionId: 'room-A', turn: 4, step: 1, at: 1796800010000 } }
const growth = { ...row, id: 'growth-1', type: 'growth', reason: 'Be clear about what I can see', before: { after: '', behavior: '', boundary: '' }, after: { after: 'Say what I can see first', behavior: 'Check input', boundary: 'Unclear images' } }
const flush = () => new Promise(resolve => setImmediate(resolve))
async function fixture(t, handler, props = {}) {
  const previous = Object.fromEntries(['window','document','Event','fetch','IS_REACT_ACT_ENVIRONMENT'].map(key => [key, globalThis[key]])), settings = getClientUiSettings()
  const { window, document } = parseHTML('<html><body><main id="root"></main></body></html>')
  Object.assign(globalThis, { window, document, Event: window.Event, IS_REACT_ACT_ENVIRONMENT: true })
  const requests = [], visits = []
  globalThis.fetch = async (url, options = {}) => {
    const request = { url: new URL(url, 'http://fixture'), method: options.method ?? 'GET', body: options.body && JSON.parse(options.body) }
    requests.push(request)
    const response = await handler(request)
    return new Response(JSON.stringify(response?.data ?? response), { status: response?.status ?? 200, headers: { 'Content-Type': 'application/json' } })
  }
  setClientUiSettings({ locale: 'en' }, { announce: false })
  const root = createRoot(document.getElementById('root'))
  const perform = async operation => act(async () => { operation(); await flush() })
  const render = next => perform(() => root.render(h(PersonalityExperiences, { sessionId: 'room-A', personalityId: 'glass', initialScope: 'session', openSession: id => visits.push(id), ...props, ...next })))
  t.after(async () => {
    await act(() => root.unmount()); setClientUiSettings(settings, { announce: false })
    for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value }
  })
  await render()
  const button = label => [...document.querySelectorAll('button')].find(node => node.textContent === label)
  const open = (lane='mood') => perform(() => Simulate.click(document.querySelector('[data-lane="'+lane+'"] .dtv-experience-row')))
  return { document, requests, visits, perform, render, button, open, click: label => { const node = button(label); assert.ok(node, `Missing button: ${label}`); return perform(() => Simulate.click(node)) } }
}

test('coordinates group mood and growth while same words from a different session stay separate', () => {
  const rows = [row, growth, { ...row, id: 'other', refs: [{ ...reference, sessionId: 'room-B' }], sessionId: 'room-B' }, { ...row, id: 'none', status: 'unchanged' }, { ...row, id: 'unknown', status: 'failed', refs: [] }]
  const groups = experienceGroups(rows)
  assert.equal(groups.length, 2)
  assert.equal(groups.find(group => group.items.some(item => item.id === row.id)).items.length, 2)
  assert.equal(experienceGroups(rows, { diagnostics: true }).length, 3)
  assert.equal(experienceGroups(rows, { type: 'growth' }).flatMap(group => group.items).length, 1)
  assert.equal(experienceGroups(rows, { session: 'room-B' }).flatMap(group => group.items)[0].id, 'other')
  assert.equal(experienceGroups(rows, { from: '2099-01-01' }).length, 0)
})

test('both scopes, pagination, diagnostics and verified source navigation preserve filters and preview text', async t => {
  const f = await fixture(t, request => {
    if (request.url.pathname.endsWith('/source')) { assert.deepEqual(request.body, { id: row.id, index: 0 }); return { sessionId: 'room-B', turn: 7, text: 'Verified original text <script>never executed</script>' } }
    if (request.url.searchParams.has('beforeId')) { assert.equal(request.url.searchParams.get('beforeId'), 'cursor-1'); return { items: [{ ...row, id: 'older', at: row.at - 1000, refs: [] }], nextCursor: null } }
    return { items: [row, growth, { ...row, id: 'diagnostic', status: 'skipped', reason: 'assessment-budget', refs: [] }], nextCursor: 'cursor-1' }
  })
  assert.equal(f.requests[0].url.searchParams.get('sessionId'), 'room-A')
  assert.equal(f.document.querySelectorAll('.dtv-experience-row').length, 2)
  await f.open()
  assert.ok(f.document.body.textContent.includes('Say what I can see first'))
  assert.ok(f.document.body.textContent.includes('Session room-A · turn 4 · step 1'))
  assert.ok(!f.document.body.textContent.includes('"family"'))
  await f.perform(() => Simulate.change(f.document.querySelector('input[type=checkbox]'), { target: { checked: true } }))
  await f.open()
  assert.ok(f.document.body.textContent.includes('The hourly assessment budget was reached'))
  await f.perform(() => Simulate.click([...f.document.querySelectorAll('.dtx-cluster button')].find(b=>b.textContent.includes('1/3'))))
  await f.click('Preview room-A · events 5–12')
  assert.equal(f.document.querySelector('.dtv-experience-original').textContent, 'Verified original text <script>never executed</script>')
  assert.equal(f.document.querySelectorAll('script').length, 0)
  await f.click('Open source session')
  assert.deepEqual(f.visits, ['room-B'])
  assert.equal(f.document.querySelector('input[type=checkbox]').checked, true)
  assert.ok(f.document.querySelector('.dtv-experience-original'))
  await f.click('Return to the original session')
  assert.deepEqual(f.visits, ['room-B','room-A'])
  await f.click('← Back to timeline')
  await f.click('Load earlier records')
  assert.equal(f.document.querySelectorAll('.dtv-experience-row').length, 2)
  assert.equal(f.button('Load earlier records'), undefined)
  await f.click('Whole personality card')
  assert.equal(f.requests.at(-1).url.searchParams.get('personalityId'), 'glass')
})

test('revocation and restoration require preview confirmation; blocked previews cannot apply and conflicts invalidate them', async t => {
  let revoked = false, blocked = true, conflict = false
  const f = await fixture(t, request => {
    if (request.url.pathname.endsWith('/preview')) return { token: 'reviewed-token', action: revoked ? 'restore' : 'undo', before: row.after, after: [], affected: [{ id: growth.id, reason: 'Needs review' }], cards: ['Glass','Shared'], ...(blocked ? { blocked: 'growth-field-changed' } : {}) }
    if (request.url.pathname.endsWith('/apply')) {
      assert.deepEqual(request.body, { id: row.id, token: 'reviewed-token' })
      if (conflict) return { status: 409, data: { error: 'Preview is stale' } }
      revoked = !revoked
      return { ok: true }
    }
    return { items: [{ ...row, revoked }], nextCursor: null }
  })
  await f.open()
  await f.click('Preview revoking this impact')
  assert.equal(f.requests.filter(request => request.url.pathname.endsWith('/apply')).length, 0)
  assert.ok(f.document.body.textContent.includes('Later changes cover the same fields'))
  assert.equal(f.button('Confirm revocation').disabled, true)
  await f.click('Cancel')
  assert.equal(f.requests.filter(request => request.url.pathname.endsWith('/apply')).length, 0)
  blocked = false
  await f.click('Preview revoking this impact')
  await f.click('Confirm revocation')
  assert.equal(revoked, true)
  await f.click('Preview restoring this impact')
  await f.click('Confirm restoration')
  assert.equal(revoked, false)
  conflict = true
  await f.click('Preview revoking this impact')
  await f.click('Confirm revocation')
  assert.equal(f.button('Confirm revocation'), undefined)
  assert.ok(f.document.body.textContent.includes('Preview is stale'))
  assert.equal(revoked, false)
})

test('source validation failures keep the user in the timeline and expose no excerpt or navigation', async t => {
  const f = await fixture(t, request => request.url.pathname.endsWith('/source') ? { status: 409, data: { error: 'Original changed; cannot verify excerpt' } } : { items: [row], nextCursor: null })
  await f.open()
  await f.click('Preview room-A · events 5–12')
  assert.ok(f.document.body.textContent.includes('Original changed; cannot verify excerpt'))
  assert.equal(f.button('Open source session'), undefined)
  assert.deepEqual(f.visits, [])
})

test('Chinese mood values use the correct scale, localize manual reasons and preserve revoked or faded history', async t => {
  const f = await fixture(t, () => ({ items: [{ ...row, reason: 'manual-edit', revoked: true, faded: true, after: [{ family: 'joy', intensity: 2, variant: 'graded', reason: '一起把事情做成了。' }] }], nextCursor: null }))
  setClientUiSettings({ locale: 'zh-CN' }, { announce: false })
  await f.render()
  await f.open()
  const text = f.document.body.textContent
  assert.ok(text.includes('手动修改'))
  assert.ok(text.includes('强度（2/3）'))
  assert.ok(text.includes('按原时间推算，这次新增的感受已自然衰减至零。'))
  assert.ok(!text.includes('界面文本暂不可用'))
  assert.ok(!text.includes('已生效 · 已撤回'))
  assert.ok(f.document.querySelector('.dtv-experience-row').textContent.includes('喜悦 2/3'))
})

test('multi-turn growth links back to each source mood without duplicating the growth or implying dependency', async t => {
  const second = { ...reference, sessionId: 'room-B', startSeq: 10, endSeq: 16 }
  const reflection = { ...growth, refs: [reference, second], at: row.at + 1000 }
  const f = await fixture(t, () => ({ items: [row, reflection, { ...row, id: 'other-mood', sessionId: 'room-B', refs: [second] }], nextCursor: null }))
  assert.equal(f.document.querySelectorAll('.dtv-experience-row').length, 2)
  await f.open('growth')
  assert.equal(f.document.querySelectorAll('.dtv-experience-related button').length, 2)
  assert.ok(f.document.querySelector('.dtv-experience-related').textContent.includes('Shared evidence does not imply dependency'))
  await f.perform(() => Simulate.click(f.document.querySelector('.dtv-experience-related button')))
  assert.equal(f.document.querySelector('.dtv-experience-impact h4').textContent, 'Mood · Glass')
  const back = f.document.querySelector('.dtv-experience-related button')
  assert.equal(back.textContent, 'Say what I can see first')
  await f.perform(() => Simulate.click(back))
  assert.equal(f.document.querySelector('.dtv-experience-impact h4').textContent, 'Personality · Glass')
  assert.equal(f.document.querySelectorAll('.dtv-experience-row').length, 2)
  assert.equal(f.requests.filter(request => request.url.pathname.endsWith('/apply')).length, 0)
})


test('native Experiences tab follows the rendered pane and returns same-session sources to Chat', async () => {
  const store = {}, calls = []
  let slot, View
  const ctx = {
    slots: {
      inject(name, install) { assert.equal(name, 'conversation.view'); install() },
      register(options, component) { slot = options; View = component },
    },
    get: () => ({ binding: id => ({ activate: view => calls.push([id,view]) }) }),
    uiWorkspace: { openSession: id => calls.push(['open',id]) },
  }
  registerExperienceView(ctx, () => store)
  assert.equal(slot.name, 'conversation.view')
  assert.equal(slot.store, store)
  const view = View({ ...slot.inject(), sessionId:'secondary', actions:{setView: view => calls.push(['select',view])} })
  const timeline = view.props.children
  assert.equal(timeline.props.initialScope,'session')
  assert.equal(timeline.props.sessionId,'secondary')
  await timeline.props.openSession('secondary')
  await timeline.props.openSession('other')
  assert.deepEqual(calls,[['secondary','chat'],['select','chat'],['open','other'],['other','chat']])
})

test('the reverse ruler keeps real intervals and separates delayed growth when ordered by effect time', async () => {
  const { scheduleMarks, scheduleTicks } = await import('../packages/client/src/experience-schedule.js')
  const delayed = { ...growth, occurredAt:row.at, at:row.at+3600000 }
  assert.equal(experienceGroups([row,delayed]).length,1)
  assert.deepEqual(experienceGroups([row,delayed],{order:'effective'}).map(g=>g.at),[delayed.at,row.at])
  const groups = experienceGroups([row,{...row,id:'near',at:row.at-120000,refs:[]}])
  assert.equal(scheduleMarks(groups,'mood',3000)[0].groups.length,2)
  assert.equal(scheduleMarks(groups,'mood',1000).length,2)
  assert.equal(scheduleMarks(groups,'growth',1000).length,0)
  const ticks = scheduleTicks(row.at,row.at-3600000,6000)
  assert.ok(ticks.length>2 && ticks.slice(1).every((tick,i)=>tick.at<ticks[i].at))
})

test('column focus toggles and overlapping experiences remain individually accessible',async t=>{
  const f=await fixture(t,()=>({items:[row,{...row,id:'near',at:row.at-1000,refs:[],after:[{...row.after[0],reason:'Second cause'}],reason:'Second cause'}]}))
  const heading=f.document.querySelector('.dtx-head button')
  for(const expected of ['true','false']){
    await f.perform(()=>Simulate.click(heading))
    assert.equal(heading.getAttribute('aria-pressed'),expected)
  }
  await f.open()
  const options=f.document.querySelectorAll('.dtx-cluster button')
  assert.equal(options.length,3)
  assert.match(options[2].textContent,/Second cause/)
  await f.perform(()=>Simulate.click(options[2]))
  assert.ok(f.document.querySelector('.dtv-experience-detail').textContent.includes('Second cause'))
  await f.click('← Back to timeline')
  assert.equal(f.document.querySelector('.dtv-experience-detail'),null)
})
