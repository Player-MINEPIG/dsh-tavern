import { createHash, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { readdirSync, rmSync, statSync } from 'node:fs'
import { atomicJson, readJsonFile } from '../../play/src/atomic-json.js'
import { decayMood, moodFeeling, moodKey } from './mood-model.js'

const LIMIT = 2 * 1024 * 1024
const invalid = message => { throw new TypeError(message) }
const conflict = () => Object.assign(new Error('The personality mood changed. Refresh and retry.'), { status: 409, code: 'MOOD_REVISION_CONFLICT' })
const empty = () => ({ revision: 0, automatic: true, assessmentModel: null, shared: true, slots: {}, reviewed: {} })
const clone = value => structuredClone(value)
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const causeKey = mood => digest([moodKey(mood), mood.updatedAt, mood.reason])
function bounded(value, length, name) {
  if (typeof value !== 'string' || !value.trim() || value.length > length) invalid('Invalid ' + name)
  return value.trim()
}
function identifier(id, name) {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(id)) invalid('Invalid ' + name)
  return id
}
function normalizeAssessmentModel(input) {
  if (input == null) return null
  if (typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !['provider', 'model'].includes(key))) invalid('Invalid assessment model')
  return { provider: bounded(input.provider, 180, 'assessment provider'), model: bounded(input.model, 300, 'assessment model') }
}
const slotMoods = slot => slot?.moods ?? (slot?.mood ? [slot.mood] : [])
function normalizeMood(input, source, now) {
  if (!input || !Number.isInteger(input.intensity) || input.intensity < 1 || input.intensity > (input.family ? 3 : 5)) invalid('Invalid mood intensity')
  const family = input.family ? bounded(input.family, 30, 'family') : undefined
  const variant = family ? input.variant ?? 'graded' : undefined
  return { ...(family ? { family, variant } : {}), feeling: family ? moodFeeling(family, input.intensity, variant) : bounded(input.feeling, 80, 'feeling'),
    intensity: input.intensity, reason: (input.reason ?? '') === '' && source === 'manual' ? '' : bounded(input.reason, 500, 'reason'), updatedAt: now, source }
}
const rawMoods = record => slotMoods(record.slots.global)
function migrateRecord(record) {
  if (record.shared === true) return record
  const slots = record.slots ?? {}, globalRevision = slots.global?.revision ?? -1, merged = new Map()
  // A global manual edit superseded older context snapshots, including explicit clears.
  for (const [, slot] of Object.entries(slots).filter(([key, slot]) => key === 'global' || slot.revision >= globalRevision)
    .sort(([a, x], [b, y]) => x.revision - y.revision || a.localeCompare(b))) {
    for (const mood of slotMoods(slot)) merged.set(moodKey(mood), clone(mood))
  }
  return { ...record, shared: true, legacySlots: clone(slots),
    slots: { global: { revision: record.revision, moods: [...merged.values()] } } }
}
function normalizeMoods(inputs, source, now, previous, preserve, observedMoods) {
  if (!Array.isArray(inputs) || inputs.length > 40) invalid('Moods must be an array of at most 40 items')
  const keys = new Set()
  return inputs.map(input => {
    const normalized = normalizeMood(input, source, now), key = moodKey(normalized)
    if (source === 'manual' && input.edited !== undefined && typeof input.edited !== 'boolean') invalid('Invalid mood edit marker')
    if (keys.has(key)) invalid('Duplicate mood family or feeling')
    keys.add(key)
    if (source === 'manual' && input.edited === true) return normalized
    const old = preserve && previous.find(mood => moodKey(mood) === key && (source === 'manual' || mood.source === 'event'))
    if (source === 'event' && observedMoods !== undefined) {
      const observed = old && observedMoods.find(mood => moodKey(mood) === key && mood.updatedAt === old.updatedAt)
      const unchanged = observed && input.updatedAt === old.updatedAt
        && ['family', 'variant', 'feeling', 'intensity', 'reason', 'source'].every(field => normalized[field] === observed[field])
      return unchanged ? { ...old } : normalized
    }
    const shown = old && decayMood(old, now)
    if (old && normalized.reason === old.reason && normalized.variant === old.variant && (
      (source === 'manual' && input.edited === false && input.updatedAt === old.updatedAt)
      || (input.updatedAt === old.updatedAt && shown && normalized.intensity === shown.intensity && normalized.feeling === shown.feeling)
      || (input.updatedAt === undefined && ((normalized.intensity === old.intensity && normalized.feeling === old.feeling)
        || (shown && normalized.intensity === shown.intensity && normalized.feeling === shown.feeling))))) return { ...old }
    return normalized
  })
}
function importedRecord(input, now) {
  if (!input || !Number.isSafeInteger(input.revision) || input.revision < 0 || input.revision > 0x7fffffff || typeof input.automatic !== 'boolean'
    || !input.slots || typeof input.slots !== 'object' || Array.isArray(input.slots)) invalid('Invalid mood resource record')
  const record = { ...empty(), revision: input.revision, automatic: input.automatic, assessmentModel: normalizeAssessmentModel(input.assessmentModel) }
  for (const [scope, slot] of Object.entries(input.slots)) {
    if (scope !== 'global' && !/^[a-f0-9]{64}$/.test(scope)) invalid('Invalid mood context')
    if (!slot || !Number.isSafeInteger(slot.revision) || slot.revision < 0 || slot.revision > record.revision) invalid('Invalid mood slot revision')
    if ((!Object.hasOwn(slot, 'moods') && !Object.hasOwn(slot, 'mood')) || (Object.hasOwn(slot, 'moods') && !Array.isArray(slot.moods))) invalid('Invalid mood slot')
    const moods = slotMoods(slot).map(mood => {
      if (!Number.isSafeInteger(mood.updatedAt) || mood.updatedAt < 0 || mood.updatedAt > now + 86400000 || !['manual', 'event'].includes(mood.source)) invalid('Invalid mood timestamp or source')
      return normalizeMood(mood, mood.source, mood.updatedAt)
    })
    if (moods.length > 40 || new Set(moods.map(moodKey)).size !== moods.length) invalid('Invalid mood collection')
    record.slots[scope] = Object.hasOwn(slot, 'moods')
      ? { revision: slot.revision, moods }
      : { revision: slot.revision, mood: moods[0] ?? null }
  }
  if (input.legacySlots !== undefined) record.legacySlots = clone(input.legacySlots)
  record.shared = input.shared === true
  return migrateRecord(record)
}

/** Bindings belong to cards; resources survive deletion. Host mutations are synchronous, including their CAS checks. */
export class PersonalityMood {
  #summaries = new Map()
  constructor(directory, { now = Date.now, nameFor = id => id } = {}) {
    this.directory = directory
    this.now = now
    this.nameFor = nameFor
  }
  file(id) { return join(this.directory, 'moods', identifier(id, 'personality id') + '.json') }
  resourceFile(id) { return join(this.directory, 'mood-resources', identifier(id, 'mood resource id') + '.json') }
  remove(id) { rmSync(this.file(id), { force: true }) }
  binding(id) {
    let saved
    try { saved = readJsonFile(this.file(id), LIMIT) }
    catch (error) { if (error.code !== 'ENOENT') throw error }
    if (saved?.resourceId) return saved
    const resourceId = randomUUID(), name = bounded(String(this.nameFor(id) || id).slice(0, 200), 200, 'resource name')
    // Write the resource first, so a failed migration leaves the original intact.
    atomicJson(this.resourceFile(resourceId), { name, record: migrateRecord(saved ?? empty()) }, LIMIT)
    const binding = { resourceId, revision: 0, offset: 0, saved: saved !== undefined }
    try { atomicJson(this.file(id), binding, LIMIT) }
    catch (error) { rmSync(this.resourceFile(resourceId), { force: true }); throw error }
    return binding
  }

  resource(resourceId) {
    try {
      const resource = readJsonFile(this.resourceFile(resourceId), LIMIT)
      if (resource.record.shared !== true) {
        resource.record = migrateRecord(resource.record)
        atomicJson(this.resourceFile(resourceId), resource, LIMIT)
      }
      return resource
    }
    catch (error) {
      if (error.code !== 'ENOENT') throw error
      throw Object.assign(new Error('Mood resource not found'), { status: 404, code: 'MOOD_RESOURCE_NOT_FOUND' })
    }
  }
  hasSavedMood(id) {
    let binding
    try { binding = readJsonFile(this.file(id), LIMIT) }
    catch (error) { if (error.code === 'ENOENT') return false; throw error }
    return !binding.resourceId || binding.saved === true || this.resource(binding.resourceId).record.revision > 0
  }
  record(id) { return this.resource(this.binding(id).resourceId).record }
  raw(id) { return clone(rawMoods(this.record(id))) }
  assessmentMoods(id, sessionId, moods) {
    const owners = this.record(id).reasonOwners ?? {}
    return moods.map(mood => owners[causeKey(mood)] === digest(sessionId)
      ? mood : { ...mood, reason: '[private cause]', privateCause: true })
  }
  read(id, sessionId) {
    const binding = this.binding(id), resource = this.resource(binding.resourceId), record = resource.record
    const now = this.now()
    const moods = rawMoods(record).map(mood => decayMood(mood, now)).filter(Boolean)
    return { personalityId: id, resourceId: binding.resourceId, resourceName: resource.name,
      bindingRevision: binding.revision, resourceRevision: record.revision, revision: binding.offset + record.revision,
      automatic: record.automatic, assessmentModel: record.assessmentModel ?? null, moods, mood: moods[0] ?? null }
  }
  change(id, sessionId, patch, source = 'manual', { observedMoods, refs = [], reason, dependsOn } = {}) {
    if (!['manual', 'event'].includes(source)) invalid('Invalid mood source')
    const binding = this.binding(id), resource = this.resource(binding.resourceId), record = resource.record
    if (patch.expectedRevision !== binding.offset + record.revision) throw conflict()
    const hasMood = Object.hasOwn(patch, 'mood'), hasMoods = Object.hasOwn(patch, 'moods')
    if (hasMood && hasMoods) invalid('Supply mood or moods separately')
    if (!hasMood && !hasMoods && patch.automatic === undefined && patch.name === undefined && patch.assessmentModel === undefined) invalid('A mood or resource setting is required')
    if (patch.automatic !== undefined && typeof patch.automatic !== 'boolean') invalid('Invalid automatic setting')
    const name = patch.name === undefined ? resource.name : bounded(patch.name, 200, 'resource name')
    const assessmentModel = normalizeAssessmentModel(patch.assessmentModel === undefined ? record.assessmentModel : patch.assessmentModel)
    const before = clone(rawMoods(record))
    const moods = hasMood || hasMoods ? normalizeMoods(hasMoods ? patch.moods : patch.mood === null ? [] : [patch.mood], source, this.now(), before, hasMoods, observedMoods) : null
    const settingsChanged = name !== resource.name || patch.automatic !== undefined && patch.automatic !== record.automatic
      || JSON.stringify(assessmentModel) !== JSON.stringify(record.assessmentModel ?? null)
    if (patch.automatic !== undefined) record.automatic = patch.automatic
    record.assessmentModel = assessmentModel
    record.revision += 1
    if (moods) {
      const prior = new Set(before.map(causeKey))
      record.reasonOwners = Object.fromEntries(moods.map(causeKey).map(key =>
        [key, prior.has(key) ? record.reasonOwners?.[key] ?? null : digest(sessionId ?? null)]))
      record.slots.global = { revision: record.revision, moods }
    }
    const after = clone(rawMoods(record))
    const entry = { type: 'mood', personalityId: id, resourceId: binding.resourceId, sessionId, refs, reason: reason ?? (source === 'manual' ? 'manual-edit' : 'automatic-assessment'),
      status: settingsChanged || JSON.stringify(before) !== JSON.stringify(after) ? 'applied' : 'unchanged', before, after,
      revision: binding.offset + record.revision, source, ...(dependsOn ? { dependsOn } : {}) }
    const save = changeId => {
      if (changeId) record.lastChangeId = changeId
      atomicJson(this.resourceFile(binding.resourceId), { name, record }, LIMIT)
    }
    if (this.experiences?.commitMood) this.experiences.commitMood(entry,save)
    else { save(); this.experiences?.add(entry) }
    return this.read(id, sessionId)
  }
  replaceMoods(id, sessionId, moods, expectedRevision, operationToken) {
    const binding = this.binding(id), resource = this.resource(binding.resourceId), record = resource.record
    if (expectedRevision !== binding.offset + record.revision) throw conflict()
    const validated = importedRecord({ ...empty(), revision: 0, slots: { global: { revision: 0, moods } } }, this.now())
    if (operationToken !== undefined && (typeof operationToken !== 'string' || !operationToken || operationToken.length > 200)) invalid('Invalid experience operation token')
    record.revision += 1
    record.slots.global = { revision: record.revision, moods: validated.slots.global.moods }
    if (operationToken !== undefined) record.lastExperienceToken = operationToken
    atomicJson(this.resourceFile(binding.resourceId), resource, LIMIT)
    return this.read(id, sessionId)
  }
  listResources() {
    let names
    try { names = readdirSync(join(this.directory, 'mood-resources')) }
    catch (error) { if (error.code === 'ENOENT') return []; throw error }
    return names.filter(name => /^[a-zA-Z0-9_-]+\.json$/.test(name)).map(name => {
      const id = name.slice(0, -5), stat = statSync(this.resourceFile(id), { bigint: true })
      const signature = [stat.ino, stat.mtimeNs, stat.ctimeNs, stat.size].join(':')
      const cached = this.#summaries.get(id)
      if (cached?.signature === signature) return clone(cached.summary)
      const resource = this.resource(id)
      const summary = { id, resourceId: id, name: resource.name, revision: resource.record.revision, automatic: resource.record.automatic,
        assessmentModel: resource.record.assessmentModel ?? null }
      this.#summaries.set(id, { signature, summary })
      return clone(summary)
    }).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  }
  bind(id, sessionId, { resourceId, expectedRevision }, { reason = 'resource-binding' } = {}) {
    const binding = this.binding(id), old = this.resource(binding.resourceId).record, target = this.resource(resourceId).record
    if (expectedRevision !== binding.offset + old.revision) throw conflict()
    const next = { resourceId, saved: true, revision: binding.revision + 1, offset: expectedRevision + 1 - target.revision }
    atomicJson(this.file(id), next, LIMIT)
    this.experiences?.add({ type: 'mood', personalityId: id, resourceId, sessionId, refs: [], reason, status: 'applied',
      before: clone(rawMoods(old)), after: clone(rawMoods(target)), revision: expectedRevision + 1, source: 'manual', previousResourceId: binding.resourceId })
    return this.read(id, sessionId)
  }
  exportResource(id, sessionId) {
    const binding = this.binding(id), { name, record } = this.resource(binding.resourceId)
    const snapshot = { format: 'dsh-tavern-mood', version: 1, name,
      record: { revision: record.revision, automatic: record.automatic, shared: true, assessmentModel: clone(record.assessmentModel ?? null), slots: clone(record.slots) } }
    return snapshot
  }
  importPayload(resource, name) {
    if (resource?.format !== 'dsh-tavern-mood' || resource.version !== 1) invalid('Unsupported mood resource')
    if (resource.context !== undefined && !/^[a-f0-9]{64}$/.test(resource.context)) invalid('Invalid exported mood context')
    return { name: bounded(name ?? resource.name, 200, 'resource name'), record: importedRecord(resource.record, this.now()) }
  }
  importIntoNewCard(id, resource, { name } = {}) {
    const file = this.file(id), payload = this.importPayload(resource, name)
    try { readJsonFile(file, LIMIT); throw conflict() }
    catch (error) { if (error.code !== 'ENOENT') throw error }
    const resourceId = randomUUID()
    atomicJson(this.resourceFile(resourceId), payload, LIMIT)
    try { atomicJson(file, { resourceId, revision: 0, offset: -payload.record.revision, saved: true }, LIMIT) }
    catch (error) { rmSync(this.resourceFile(resourceId), { force: true }); throw error }
    this.experiences?.add({ type: 'mood', personalityId: id, resourceId, refs: [], reason: 'resource-import', status: 'applied',
      before: [], after: clone(rawMoods(payload.record)), revision: 0, source: 'manual' })
    return this.read(id)
  }
  importResource(id, sessionId, { resource, expectedRevision, name }) {
    const payload = this.importPayload(resource, name), state = this.read(id, sessionId)
    if (expectedRevision !== state.revision) throw conflict()
    const resourceId = randomUUID()
    atomicJson(this.resourceFile(resourceId), payload, LIMIT)
    try { return this.bind(id, sessionId, { resourceId, expectedRevision }, { reason: 'resource-import' }) }
    catch (error) {
      // A receipt failure after bind commits must not remove the now-live resource.
      if (this.binding(id).resourceId !== resourceId) rmSync(this.resourceFile(resourceId), { force: true })
      throw error
    }
  }
  // Reserve a completed event before spending a provider call; restarts/replays never judge it twice.
  reserve(id, sessionId, createdAt, endSeq, expectedRevision, signature, mode) {
    return this.reservation(id, sessionId, createdAt, endSeq, expectedRevision, signature, mode).reserved
  }
  reservation(id, sessionId, createdAt, endSeq, expectedRevision, signature, mode) {
    const binding = this.binding(id), resource = this.resource(binding.resourceId), record = resource.record
    const rejected = reason => ({ reserved: false, reason })
    if (binding.offset + record.revision !== expectedRevision) return rejected('revision-changed')
    if (!record.automatic) return rejected('automatic-disabled')
    const key = createHash('sha256').update(JSON.stringify([sessionId, createdAt])).digest('hex')
    if ((record.reviewed[key] ?? -1) >= endSeq) return rejected('already-reviewed')
    const now = this.now()
    const recent = (record.assessments ?? []).filter(row => row.at > now - 3600000)
    const assesses = mode === 'assess' || mode === 'resolve'
    if (assesses && recent.length >= 4) return rejected('assessment-budget')
    if (assesses && recent.some(r => r.signature === signature && r.at > now - 900000)) return rejected('repeated-event')
    record.assessments = assesses ? [...recent, { at: now, signature }] : recent
    record.reviewed[key] = endSeq
    atomicJson(this.resourceFile(binding.resourceId), resource, LIMIT)
    return { reserved: true }
  }
}
