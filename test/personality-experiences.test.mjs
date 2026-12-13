import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Readable } from 'node:stream'
import { PersonalityStore } from '../packages/personality/src/store.js'
import { PersonalityEvolution } from '../packages/personality/src/evolution.js'
import { Experiences } from '../packages/personality/src/experiences.js'
import { createPersonalityApiHandler } from '../packages/personality/src/server.js'
import { diagnosticReference } from '../packages/personality/src/turn-assessment.js'
import { API_V1 } from '../packages/identity.js'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(),'tavern-experiences-'))
  t.after(() => rmSync(dir,{recursive:true,force:true}))
  let clock = 1000
  const now = () => clock
  function open() {
    const cards = new PersonalityStore(dir,{now}), growth = new PersonalityEvolution(cards.storageDir,cards)
    return new Experiences(cards,growth,{now})
  }
  const log = open(), id = log.cards.create({name:'First'}).id
  const change = (session,moods,source='event',extra={}) => {
    log.moods.change(id,session,{expectedRevision:log.moods.read(id,session).revision,moods},source,extra)
    return log.list({sessionId:session}).items[0]
  }
  return {open,log,id,change,tick:ms=>{clock+=ms}}
}
const anger = {family:'anger',intensity:3,reason:'blocked'}
const joy = {family:'joy',intensity:2,reason:'good news'}
const toggle = (log,id) => log.apply(id,log.preview(id).token)

test('one timeline, two views, selective undo, replay, decay and restart', t => {
  const {log,id,change,open,tick} = fixture(t)
  const first = change('a',[anger])
  const next = change('a',[])
  change('b',[joy])
  assert.equal(log.list({personalityId:id}).items.length,3)
  assert.equal(log.list({sessionId:'a'}).items.length,2)
  assert.deepEqual(log.preview(first.id).affected.map(x=>x.id),[next.id])
  const {token} = log.preview(first.id)
  log.apply(first.id,token)
  const restored = open()
  restored.apply(first.id,token)
  assert.equal(restored.entry(first.id).operations.length,1)
  assert.equal(restored.entry(next.id).review,true)
  assert.equal(restored.moods.read(id,'c').mood.family,'joy')
  toggle(restored,first.id)
  assert.equal(restored.entry(next.id).review,false)
  toggle(restored,next.id)
  assert.deepEqual(restored.moods.raw(id).map(x=>x.family).sort(),['anger','joy'])
  tick(24*3600000)
  assert.deepEqual(restored.preview(next.id).before,[])
  toggle(restored,next.id)
  assert.equal(restored.moods.read(id,'a').mood,null)
})
test('newer manual edits survive, stale confirmations fail, binding is not a wheel edit',t=>{
  const {log,id,change,tick}=fixture(t)
  const first=change('a',[anger]), {token}=log.preview(first.id)
  tick(100)
  change('b',[{...anger,intensity:1}],'manual')
  assert.throws(()=>log.apply(first.id,token),{status:409})
  const other=log.cards.create({name:'Second'}).id
  log.moods.bind(other,'b',{resourceId:first.resourceId,expectedRevision:0})
  assert.equal(log.list({personalityId:other}).items[0].canUndo,false)
  assert.deepEqual(log.preview(first.id).cards.sort(),['First','Second'])
  toggle(log,first.id)
  assert.equal(log.moods.read(id,'c').mood.intensity,1)
})
test('pagination, multiple sources and diagnostic original text are verified at read time',async t=>{
  const {log,id}=fixture(t)
  const meta={id:'room',createdAt:5}, events=[{seq:0,type:'turn/start',data:{turn:3}},
    {seq:1,type:'user/message',data:{content:[{type:'text',text:'hello'}]}},
    {seq:2,type:'turn/end',data:{turn:3}}]
  const ref=diagnosticReference({id:meta.id,header:meta,snapshotEvents:()=>events},events.at(-1))
  const entry=log.add({type:'mood',personalityId:id,status:'skipped',refs:[ref,{sessionId:'other'}]})
  log.add({type:'growth',personalityId:id,status:'unchanged',refs:[ref]})
  const page=log.list({sessionId:'room',limit:1})
  assert.equal(log.list({sessionId:'room',beforeId:page.nextCursor}).items[0].id,entry.id)
  assert.equal(log.list({sessionId:'other'}).items[0].id,entry.id)
  const inspect=()=>({meta,events})
  assert.deepEqual(await log.source(entry.id,0,inspect),{sessionId:'room',turn:3,text:'user: hello'})
  events[1].data.content[0].text='changed'
  await assert.rejects(log.source(entry.id,0,inspect),{status:404})
})
test('only matching active request text confirms a delivery, once per revision',t=>{
  const {log,change,open,id}=fixture(t)
  const row=change('a',[anger])
  const snapshot={resources:{personalityCard:{id,moodRevision:row.revision}},personalitySections:[{text:'actual guidance',sources:[{field:'mood',resourceRevision:row.revision}]}]}
  log.observeRequest(snapshot,{sessionId:'b',system:'complete override'},1,0)
  assert.equal(log.entry(row.id).delivery,undefined)
  for (const turn of [2,3]) log.observeRequest(snapshot,{sessionId:'b',system:'actual guidance'},turn,1)
  assert.equal(open().entry(row.id).delivery.turn,2)
})
test('interrupted undo is reconciled against durable resource receipt',t=>{
  const {log,id,change,open}=fixture(t)
  const row=change('a',[joy]), {token}=log.preview(row.id)
  const op={id:row.id,action:'undo',token,at:1001}
  writeFileSync(log.intent,JSON.stringify({op,personalityId:id,resourceId:row.resourceId,revision:row.revision}))
  log.moods.replaceMoods(id,'a',[],row.revision,token)
  assert.equal(open().entry(row.id).revoked,true)
})
test('HTTP requires exactly one scope and confirmation of the current preview',async t=>{
  const {log,id,change}=fixture(t)
  const row=change('a',[joy])
  const handler=createPersonalityApiHandler(log.cards,{experiences:log})
  async function request(path,body) {
    const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[])
    Object.assign(req,{url:API_V1+'/personalities/experiences'+path,method:body?'POST':'GET',headers:{}})
    const res={setHeader(){},end(data){this.body=JSON.parse(data)}}
    await handler(req,res)
    return res
  }
  assert.equal((await request('?sessionId=a&personalityId='+id)).statusCode,400)
  assert.equal((await request('?personalityId='+id)).body.items[0].id,row.id)
  const {token}=(await request('/preview',{id:row.id})).body
  assert.equal((await request('/apply',{id:row.id})).statusCode,409)
  assert.equal((await request('/apply',{id:row.id,token})).statusCode,200)
  assert.equal(log.moods.read(id,'b').mood,null)
})

test('growth is listed once, including after reversal and restart, and sharing evidence is not a dependency',t=>{
  const {log,id,change,open}=fixture(t)
  const ref={kind:'original',sessionId:'a',sessionCreatedAt:5,endSeq:3,occurredAt:91}
  const feeling=change('a',[anger],'event',{refs:[ref]})
  log.evolution.enqueue(id,ref)
  log.evolution.finish(id,log.evolution.record(id).revision,[ref],ref,
    {before:'Previously',after:'I check assumptions',behavior:'Ask first',boundary:'When unsure',reason:'Feedback'},{partial:true})
  const changes=()=>log.list({personalityId:id}).items.filter(r=>r.type==='growth'&&r.status==='applied')
  assert.equal(changes().length,1)
  const growth=changes()[0]
  assert.equal(growth.occurredAt,91)
  toggle(log,feeling.id)
  assert.equal(log.evolution.current(id).after,growth.after.after)
  toggle(log,growth.id)
  assert.equal(changes().length,1)
  const restarted=open()
  assert.equal(restarted.evolution.current(id),null)
  toggle(restarted,growth.id)
  assert.equal(restarted.evolution.current(id).after,growth.after.after)
})
test('a committed mood survives a journal interruption, including the original source', t=>{
  const {log,id,open}=fixture(t)
  log.write=()=>{throw new Error('simulated interruption')}
  assert.throws(()=>log.moods.change(id,'source',{expectedRevision:0,moods:[joy]}),/interruption/)
  const restarted=open()
  const items=restarted.list({sessionId:'source'}).items
  assert.equal(items.length,1)
  toggle(restarted,items[0].id)
  assert.deepEqual(restarted.moods.raw(id),[])
})
test('the card view includes shared changes made during the binding only', t=>{
  const {log,change}=fixture(t)
  const old=change('a',[anger])
  const id=log.cards.create({name:'Other'}).id
  log.moods.bind(id,'b',{resourceId:old.resourceId,expectedRevision:0})
  const fresh=change('a',[joy])
  const items=log.list({personalityId:id}).items
  assert.ok(items.some(r=>r.id===fresh.id))
  assert.ok(!items.some(r=>r.id===old.id))
})

test('a new feeling after expiry remains independent when an old feeling is withdrawn',t=>{
  const {log,id,change,tick}=fixture(t)
  const old=change('a',[anger])
  tick(24*3600000)
  change('b',[{...anger,reason:'unrelated new event'}])
  assert.equal(log.list({sessionId:'a'}).items[0].faded,true)
  assert.deepEqual(log.preview(old.id).affected,[])
  toggle(log,old.id)
  assert.equal(log.moods.read(id,'c').mood.reason,'unrelated new event')
})
