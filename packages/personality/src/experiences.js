import { randomUUID } from 'node:crypto'
import { existsSync, readdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual as same } from 'node:util'
import { atomicJson, readJsonFile } from '../../play/src/atomic-json.js'
import { evidenceHash } from './turn-assessment.js'
import { decayMood, moodKey } from './mood-model.js'
import { experienceSource } from './evidence.js'

const LIMIT = 4 * 1024 * 1024
const conflict = message => Object.assign(new Error(message), { status: 409, code: 'EXPERIENCE_CONFLICT' })
const missing = () => Object.assign(new Error('Experience not found'), { status: 404, code: 'EXPERIENCE_NOT_FOUND' })
const byKey = values => new Map(values.map(value => [moodKey(value), value]))
const visible = (values, now) => values.map(value => decayMood(value, now)).filter(Boolean)
const sessions = row => new Set([row.sessionId, ...row.refs.flatMap(ref =>
  [ref.sessionId, ref.origin?.sessionId, ...(ref.origins ?? []).map(origin => origin.sessionId)])].filter(Boolean))
// A single external document can have several original turns. Each gets its
// own verified destination, while the reflection still appears only once.
const destinations = refs => (refs ?? []).flatMap(ref => ref.kind === 'external' && ref.origins?.length
  ? ref.origins.map(origin => ({ ...ref, origin, sessionId: origin.sessionId })) : [ref])
const changed = row => {
  const a = byKey(row.before), b = byKey(row.after)
  return [...new Set([...a.keys(), ...b.keys()])].filter(key => !same(a.get(key), b.get(key)))
}

// Replay only the affected families. A subsequent manual edit establishes its
// own baseline. An automatic transition of the same feeling consumes the
// previous value and needs review when that value disappears.
function replay(rows, current, target, toggled) {
  const updates = new Map()
  for (const row of rows) for (const key of changed(row)) {
    if (!updates.has(key)) updates.set(key,[])
    updates.get(key).push(row)
  }
  const state = byKey(current), reviews = new Set()
  for (const [key,chain] of updates) {
    let value = byKey(chain[0].before).get(key), invalid = false
    for (const row of chain) {
      const revoked = row.id === target.id && toggled ? !row.revoked : row.revoked
      const prior = byKey(row.before).get(key), next = byKey(row.after).get(key)
      if (revoked) { invalid = true; continue }
      const manual = row.source === 'manual' || next?.source === 'manual'
      const independent = !prior || !decayMood(prior,row.at)
      if (!manual && !independent && invalid && !same(prior, value)) { reviews.add(row.id); continue }
      value = next
      invalid = false
    }
    if (value) state.set(key, value)
    else state.delete(key)
  }
  return { values: [...state.values()], reviews }
}

// Each file is one immutable receipt. The directory is the durable log. Both
// views project the same receipts. No chat text or model reasoning is copied.
export class Experiences {
  constructor(cards, evolution, { now = Date.now } = {}) {
    this.cards = cards
    this.moods = cards.moods
    this.evolution = evolution
    this.now = now
    this.dir = join(cards.storageDir, 'experiences')
    this.records = null
    this.sequence = null
    this.intent = join(this.dir, 'pending.json')
    this.deliveries = new Map()
    this.moodIntent = join(this.dir, 'mood-pending.json')
    this.moods.experiences = evolution.experiences = this
    if (existsSync(this.intent) || existsSync(this.moodIntent)) this.load()
  }
  files() {
    return existsSync(this.dir) ? readdirSync(this.dir).filter(f => /^\d{16}\.json$/.test(f)).sort() : []
  }
  load() {
    if (this.records) return
    const files = this.files()
    const records = files.map(f => readJsonFile(join(this.dir, f), LIMIT))
    this.sequence = Number(files.at(-1)?.slice(0,16) ?? 0)
    this.records = records
    this.recover()
  }
  // Finish an interrupted confirmation only if the target store has its receipt.
  recover() {
    if (existsSync(this.moodIntent)) {
      const row = readJsonFile(this.moodIntent,LIMIT)
      if (!this.records.some(r => r.id === row.id) && this.moods.resource(row.resourceId).record.lastChangeId === row.id) this.write(row)
      unlinkSync(this.moodIntent)
    }
    if (!existsSync(this.intent)) return
    const { op, personalityId, resourceId, revision } = readJsonFile(this.intent,LIMIT)
    if (!this.records.some(r => r.token === op.token)) {
      const committed = resourceId
        ? this.moods.resource(resourceId).record.lastExperienceToken === op.token
        : this.evolution.record(personalityId).history.some(r => r.experienceId === op.id && r.revision === revision + 1 &&
          r.kind === (op.action === 'undo' ? 'experience-withdraw' : 'experience-restore'))
      if (committed) this.write(op)
    }
    unlinkSync(this.intent)
  }
  observeRequest(snapshot, options, turn, step) {
    const card = snapshot?.resources?.personalityCard
    if (!card) return
    const last = options.messages?.findLast(m => m.role === 'system')?.content
    const system = options.system ?? (Array.isArray(last) ? last.map(b => b.text).join('\n') : last)
    if (typeof system !== 'string') return
    for (const [type,revision,field] of [['mood',card.moodSuppressed ? null : card.moodRevision,'mood'],['growth',card.selfRevision,'evolution/after']]) {
      if (revision == null || !snapshot.personalitySections?.some(part =>
        part.sources?.some(s => s.field === field && s.resourceRevision === revision) && part.text && system.includes(part.text))) continue
      const deliveryKey = this.deliveryPath(card.id,type,revision)
      if (this.deliveries.has(deliveryKey) || existsSync(deliveryKey)) continue
      const delivery = { sessionId: options.sessionId, turn, step, at: this.now() }
      atomicJson(deliveryKey,delivery,LIMIT)
      this.deliveries.set(deliveryKey,delivery)
    }
  }
  deliveryPath(id,type,revision) {
    return join(this.dir,'requests',evidenceHash([id,type,revision]) + '.json')
  }
  delivery(row) {
    if (row.status !== 'applied') return
    const file = this.deliveryPath(row.personalityId,row.type,row.revision)
    if (!this.deliveries.has(file) && existsSync(file)) this.deliveries.set(file,readJsonFile(file,LIMIT))
    return this.deliveries.get(file)
  }
  write(row) {
    // Appending a turn must not deserialize all previous conversations.
    this.sequence ??= Number(this.files().at(-1)?.slice(0,16) ?? 0)
    const file = String(++this.sequence).padStart(16, '0') + '.json'
    atomicJson(join(this.dir, file), row, LIMIT)
    this.records?.push(structuredClone(row))
    return row
  }
  add(input) { return this.write(this.prepare(input)) }
  commitMood(input,save) {
    if (existsSync(this.moodIntent)) { this.load(); this.recover() }
    const row = this.prepare(input)
    atomicJson(this.moodIntent,row,LIMIT)
    save(row.id)
    this.write(row)
    unlinkSync(this.moodIntent)
  }
  prepare(input) {
    const refs = (input.refs ?? []).filter(Boolean)
    const times = refs.map(ref => ref.occurredAt ?? ref.origin?.occurredAt).filter(Number.isFinite)
    const sharedWith = input.type === 'mood' && input.status === 'applied' && !input.previousResourceId
      ? this.boundCards(input.resourceId).map(card => card.id) : []
    return { ...input, sharedWith, occurredAt: times.length ? Math.min(...times) : undefined, id: randomUUID(), at: input.at ?? this.now(), refs,
      personalityName: this.cards.scopeIndex?.summary(input.personalityId)?.name ?? input.personalityName }
  }
  cardSummaries() {
    try { return this.cards.scopeMetadata().items }
    catch { return this.cards.list() }
  }
  boundCards(resourceId) {
    return this.cardSummaries().filter(c => existsSync(this.moods.file(c.id)) && this.moods.binding(c.id).resourceId === resourceId)
  }
  rows() {
    this.load()
    this.recover()
    const names = new Map(this.cardSummaries().map(c => [c.id,c.name]))
    const entries = this.records.filter(r => !r.action && !r.deliveryKey)
    const seen = new Set(entries.filter(r => r.type === 'growth' && r.status === 'applied').map(r => r.personalityId + ':' + (r.effectRevision ?? r.revision)))
    const older = [...names.keys()].flatMap(id => this.evolution.legacyExperiences?.(id) ?? [])
      .filter(r => !seen.has(r.personalityId + ':' + (r.effectRevision ?? r.revision)))
    const map = new Map([...older,...entries].map(r => [r.id, { ...r, refs: destinations(r.refs),
      personalityName: r.personalityName ?? names.get(r.personalityId), operations: [], revoked: false, review: false,
      canUndo: r.status === 'applied' && names.has(r.personalityId) && !r.previousResourceId && !r.blocked && r.canUndo !== false && (r.type !== 'mood' || changed(r).length > 0) }]))
    for (const op of this.records) {
      if (!op.action) continue
      const row = map.get(op.id)
      if (!row) continue
      row.revoked = op.action === 'undo'
      row.operations.push({ at: op.at, action: op.action, token: op.token })
      for (const id of op.review ?? []) if (map.has(id)) map.get(id).review = true
      for (const id of op.clear ?? []) if (map.has(id)) map.get(id).review = false
    }
    return map
  }
  present(row) {
    const item = { ...row, delivery: this.delivery(row) }
    if (row.type === 'mood' && Array.isArray(row.before) && Array.isArray(row.after)) {
      const keys = changed(row)
      const introduced = row.after.filter(mood => keys.includes(moodKey(mood)))
      item.faded = introduced.length > 0 && !visible(introduced,this.now()).length
      // Replay needs raw clocks. The timeline shows what the wheel displayed then.
      item.before = visible(row.before,row.at)
      item.after = visible(row.after,row.at)
    }
    return item
  }
  list({ sessionId, personalityId, beforeId, limit = 100 }) {
    if (!!sessionId === !!personalityId || !Number.isSafeInteger(limit) || limit < 1 || limit > 200) throw new TypeError('Specify one scope and a valid page size')
    const rows = [...this.rows().values()].reverse().filter(r => personalityId ? r.personalityId === personalityId || r.sharedWith?.includes(personalityId) : sessions(r).has(sessionId))
      .sort((a,b) => b.at - a.at)
    const start = beforeId ? rows.findIndex(r => r.id === beforeId) + 1 : 0
    if (beforeId && !start) throw missing()
    const items = rows.slice(start,start + limit).map(row => this.present(row))
    return { items, nextCursor: rows.length > start + limit ? items.at(-1).id : null }
  }
  entry(id, rows = this.rows()) {
    const row = rows.get(id)
    if (!row) throw missing()
    return { ...row, delivery: this.delivery(row) }
  }
  source(id, index, inspect) {
    return experienceSource(this.evolution, this.entry(id), index, inspect)
  }
  moodPlan(row, rows) {
    const id = row.personalityId
    const bound = this.boundCards(row.resourceId)
    const cards = bound.map(c => c.name)
    if (!bound.some(c => c.id === id)) return { cards, blocked: 'The original mood resource is no longer bound to this card.' }
    const current = this.moods.raw(id), revision = this.moods.read(id,row.sessionId).revision
    const history = rows.filter(r => r.type === 'mood' && r.resourceId === row.resourceId && !r.previousResourceId && r.status === 'applied')
    const old = replay(history,current,row,false), next = replay(history,current,row,true)
    const now = this.now()
    const result = { cards, revision, before: visible(current, now), after: visible(next.values, now), raw: next.values,
      review: [...next.reviews].filter(id => !old.reviews.has(id)), clear: [...old.reviews].filter(id => !next.reviews.has(id)) }
    if (!changed(row).length || !same(byKey(old.values),byKey(current)) || next.values.length > 40)
      result.blocked = 'Cannot safely separate this change from the current mood. Review the wheel first.'
    return result
  }
  plan(id) {
    const map = this.rows(), row = this.entry(id,map), rows = [...map.values()]
    if (!row.canUndo) throw conflict('This record has no reversible change.')
    const action = row.revoked ? 'restore' : 'undo'
    const plan = row.type === 'mood' ? this.moodPlan(row,rows) : this.evolution.previewExperience(row,row.revoked)
    const linked = rows.filter(r => !r.revoked && r.dependsOn?.includes(id))
    if (linked.some(r => ![...(plan.review ?? []), ...(plan.clear ?? [])].includes(r.id)))
      plan.blocked = 'Review the dependent changes before modifying this experience.'
    const affected = [...new Set([...(plan.review ?? []), ...(plan.clear ?? []), ...linked.map(r => r.id)])]
      .map(key => ({ id: key, reason: map.get(key)?.reason || key }))
    const token = evidenceHash([id,action,row.operations.length,plan,affected])
    return { row, plan, action, affected, token }
  }
  preview(id) {
    const { plan,action,affected,token } = this.plan(id)
    return { token, action, affected, cards: plan.cards ?? [], before: plan.before, after: plan.after, blocked: plan.blocked }
  }
  apply(id, token) {
    const entry = this.entry(id)
    if (token && entry.operations.at(-1)?.token === token) return
    const result = this.plan(id), { row,plan,action } = result
    if (result.token !== token || plan.blocked) throw conflict(plan.blocked || 'The state changed. Preview again.')
    const op = { id, action, token, at: this.now(), review: plan.review, clear: plan.clear }
    atomicJson(this.intent, { op, personalityId: row.personalityId, resourceId: row.resourceId, revision: plan.revision }, LIMIT)
    if (row.type === 'mood') this.moods.replaceMoods(row.personalityId,row.sessionId,plan.raw,plan.revision,token)
    else this.evolution.applyExperience(row,row.revoked,plan.revision)
    this.write(op)
    unlinkSync(this.intent)
  }
}
