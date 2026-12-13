import { join } from 'node:path'
import { rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { atomicJson, readJsonFile } from '../../play/src/atomic-json.js'

const MAX_LEDGER_BYTES = 16 * 1024 * 1024
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const scopeKey = ref => digest([ref.sessionId, ref.sessionCreatedAt])
const refKey = ref => scopeKey(ref) + ':' + ref.endSeq
const effectFields = ['after', 'behavior', 'boundary']
const effectState = row => Object.fromEntries(effectFields.map(key => [key, row?.[key] ?? '']))
const experienceRefs = evidence => (evidence?.items ?? [evidence]).filter(Boolean).map(ref => ({
  ...structuredClone(ref), ...(ref.sessionId || !ref.origin?.sessionId ? {} : { sessionId: ref.origin.sessionId }),
}))
const initial = () => ({ version: 1, revision: 0, config: { enabled: true, referenceSource: 'original', assessmentInterval: 4, refreshMode: 'immediate', assessmentModel: null, assessmentInstructions: '' },
  generation: 0, history: [], receipts: [], observed: {}, pending: {}, attempts: {}, turnCounts: {} })

function reject(message, code = 'INVALID_EVOLUTION', status = 400) {
  throw Object.assign(new Error(message), { code, status })
}

function bounded(value, max, label) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) reject(`Invalid ${label}`)
  return value.trim()
}

const evidenceKeys = reference => (reference?.items ?? [reference]).flatMap(ref => ref?.kind === 'external'
  ? [digest([ref.source, ref.id, ref.version]), digest([ref.source, ref.id, ref.textHash])]
  : ref?.kind === 'original' ? [digest(['original', ref.sessionId, ref.sessionCreatedAt, ref.endSeq])] : [])

export class PersonalityEvidenceSources {
  #sources = new Map()
  version = 1
  list(personalityId) {
    const sources = [...this.#sources].filter(([, source]) => personalityId === undefined || !source.supports || source.supports(personalityId) === true)
    return ['original', ...sources.map(([id]) => id)]
  }
  get(id) { return this.#sources.get(id) }
  register(source) {
    if (!source || typeof source.id !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,79}$/i.test(source.id) ||
      source.id === 'original' || this.#sources.has(source.id) || typeof source.resolve !== 'function') reject('Invalid or duplicate evidence source')
    if (source.read !== undefined && typeof source.read !== 'function') reject('Invalid evidence reader')
    if (source.supports !== undefined && typeof source.supports !== 'function') reject('Invalid evidence source scope')
    const provider = { resolve: source.resolve.bind(source), read: source.read?.bind(source), supports: source.supports?.bind(source) }
    this.#sources.set(source.id, provider)
    return () => { if (this.#sources.get(source.id) === provider) this.#sources.delete(source.id) }
  }
}

export function validateChange(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) reject('Invalid self-revision')
  const output = {}
  for (const key of ['before', 'after', 'behavior', 'boundary', 'reason']) output[key] = bounded(value[key], 1200, key)
  if (output.after === output.before) reject('Unchanged self-revision')
  return output
}

export class PersonalityEvolution {
  #cache = new Map()
  #manual = new WeakMap()
  constructor(directory, cards, sources = new PersonalityEvidenceSources()) {
    this.directory = join(directory, 'revisions')
    this.cards = cards
    this.sources = sources
  }
  record(id) {
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(id)) reject('Invalid personality identity')
    if (!this.#cache.has(id)) {
      this.cards.get(id)
      let data
      try { data = readJsonFile(join(this.directory, `${id}.json`), MAX_LEDGER_BYTES) }
      catch (e) { if (e.code !== 'ENOENT') throw e; data = initial() }
      if (data?.version !== 1 || !Number.isSafeInteger(data.revision) || !Array.isArray(data.history) ||
        !Array.isArray(data.receipts) || !data.config || !data.observed) reject('Invalid personality ledger', 'EVOLUTION_STORAGE', 500)
      data.config.assessmentInterval ??= 1
      data.config.refreshMode ??= 'immediate'
      data.config.assessmentModel ??= null
      data.config.assessmentInstructions ??= ''
      data.pending ??= {}
      data.attempts ??= {}
      data.turnCounts ??= {}
      // Older ledgers retain their original cadence and evidence history.
      data.reviewedEvidence = { ...Object.fromEntries(data.history.flatMap(row => evidenceKeys(row.evidence)).map(key => [key, true])), ...data.reviewedEvidence }
      this.#cache.set(id, data)
    }
    return this.#cache.get(id)
  }
  save(id, data) {
    atomicJson(join(this.directory, `${id}.json`), data, MAX_LEDGER_BYTES)
    this.#cache.set(id, data)
  }
  remove(id) {
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(id)) reject('Invalid personality identity')
    this.#cache.delete(id)
    rmSync(join(this.directory, `${id}.json`), { force: true })
  }
  current(id) {
    const row = this.record(id).history.at(-1)
    return row?.after ? structuredClone(row) : null
  }
  experience(id, values) {
    return this.experiences?.add({ type: 'growth', personalityId: id, ...values })
  }
  legacyExperiences(id) {
    let before = effectState(null)
    return this.record(id).history.map(row => {
      const after = effectState(row), refs = experienceRefs(row.evidence)
      const entry = { id: `growth-${id}-${row.revision}`, type: 'growth', personalityId: id,
        sessionId: refs[0]?.sessionId, at: row.at, status: 'applied', reason: row.reason,
        revision: row.revision, effectRevision: row.revision, refs,
        before: row.beforeState ?? before, after: row.afterState ?? after,
        ...(row.kind === 'revision' ? {} : { blocked: 'whole-revision-rollback' }) }
      before = after
      return ['revision', 'rollback'].includes(row.kind) ? structuredClone(entry) : null
    }).filter(Boolean)
  }
  previewExperience(entry, restore = false) {
    const state = this.record(entry.personalityId), before = effectState(this.current(entry.personalityId))
    const blocked = reason => ({ before, after: before, revision: state.revision, blocked: reason })
    const original = state.history.find(row => row.revision === entry.effectRevision)
    if (entry.status !== 'applied' || typeof entry.id !== 'string' || !entry.id || !original || original.kind !== 'revision') return blocked('growth-effect-unavailable')
    const prior = state.history[state.history.indexOf(original) - 1]
    const from = original.beforeState ?? effectState(prior), to = original.afterState ?? effectState(original)
    const last = state.history.findLast(row => row.experienceId === entry.id)
    const desiredKind = restore ? 'experience-restore' : 'experience-withdraw'
    if (last?.kind === desiredKind) return { before, after: before, revision: state.revision }
    if (restore && !last) return blocked('growth-effect-not-withdrawn')
    const expected = restore ? from : to, target = restore ? to : from
    const keys = effectFields.filter(key => from[key] !== to[key])
    if (keys.some(key => before[key] !== expected[key])) return blocked('growth-field-changed')
    // A later revision may expressly declare dependency without sharing a field.
    if (state.history.some(row => row.revision > original.revision && row.dependsOn?.includes(original.revision))) return blocked('growth-dependent-revision')
    const after = { ...before, ...Object.fromEntries(keys.map(key => [key, target[key]])) }
    return { before, after, revision: state.revision }
  }
  applyExperience(entry, restore = false, revision) {
    const id = entry.personalityId, state = this.record(id)
    if (!Number.isSafeInteger(revision) || revision !== state.revision) reject('Personality changed; refresh the preview.', 'EVOLUTION_CONFLICT', 409)
    const preview = this.previewExperience(entry, restore)
    if (preview.blocked) reject(preview.blocked, 'EVOLUTION_CONFLICT', 409)
    if (digest(preview.before) === digest(preview.after)) return preview
    const original = state.history.find(row => row.revision === entry.effectRevision)
    const next = { ...state, revision: state.revision + 1, generation: state.generation + 1,
      pending: {}, attempts: {}, authorized: {}, history: [...state.history, {
        ...preview.after, before: preview.before.after, beforeState: preview.before, afterState: preview.after,
        revision: state.revision + 1, kind: restore ? 'experience-restore' : 'experience-withdraw',
        experienceId: entry.id, effectRevision: entry.effectRevision, evidence: original.evidence,
        reason: restore ? '用户恢复单项人格影响' : '用户撤回单项人格影响', at: Date.now(),
      }] }
    this.save(id, next)
    return { ...preview, revision: next.revision }
  }
  notice(id) {
    const row = this.record(id).history.at(-1)
    return row ? { kind: row.kind, revision: row.revision, before: row.before, after: row.after, personalityId: id } : null
  }
  view(id) {
    this.cards.get(id)
    const state = this.record(id)
    const deferredReasons = {}
    for (const entry of Object.values(state.attempts)) deferredReasons[entry.reason] = (deferredReasons[entry.reason] ?? 0) + 1
    return { revision: state.revision, config: structuredClone(state.config), current: this.current(id),
      deferredCount: Object.keys(state.attempts).length, deferredReasons,
      history: structuredClone(state.history), availableSources: this.sources.list(id),
      pendingCount: Object.values(state.pending).reduce((n,refs) => n + refs.length, 0) }
  }
  mutate(id, kind, body) {
    this.cards.get(id)
    const state = this.record(id)
    const op = bounded(body?.operationId, 180, 'operationId')
    if (!Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 0) reject('Invalid expectedRevision')
    const signatureFields = [kind, body.expectedRevision, body.enabled, body.referenceSource, body.assessmentInterval, body.refreshMode, body.targetRevision]
    if (body.assessmentModel !== undefined || body.assessmentInstructions !== undefined) signatureFields.push(body.assessmentModel == null ? body.assessmentModel : [body.assessmentModel.provider, body.assessmentModel.model], body.assessmentInstructions)
    const signature = digest(signatureFields)
    const previous = state.receipts.find(r => r.id === op)
    if (previous) {
      if (previous.signature !== signature) reject('Operation ID reused', 'EVOLUTION_CONFLICT', 409)
      return this.view(id)
    }
    if (state.revision !== body.expectedRevision) reject('Personality changed; refresh before editing.', 'EVOLUTION_CONFLICT', 409)
    const next = { ...state, revision: state.revision + 1, generation: state.generation + 1, receipts: [...state.receipts, { id: op, signature }] }
    if (kind === 'config') {
      const source = body.referenceSource ?? state.config.referenceSource
      // Allow disabling a previously configured adapter after it has been uninstalled.
      if (typeof body.enabled !== 'boolean' || (!this.sources.list(id).includes(source) && (body.enabled || source !== state.config.referenceSource))) {
        reject('Invalid evolution configuration')
      }
      const assessmentInterval = body.assessmentInterval ?? state.config.assessmentInterval
      if (!Number.isSafeInteger(assessmentInterval) || assessmentInterval < 1 || assessmentInterval > 8) reject('Assessment interval must be 1–8 turns')
      const refreshMode = body.refreshMode ?? state.config.refreshMode
      if (!['immediate', 'session-compaction'].includes(refreshMode)) reject('Invalid personality refresh mode')
      const requestedModel = body.assessmentModel === undefined ? state.config.assessmentModel : body.assessmentModel
      let assessmentModel = null
      if (requestedModel !== null) {
        if (!requestedModel || typeof requestedModel !== 'object' || Array.isArray(requestedModel) || Object.keys(requestedModel).some(key => !['provider', 'model'].includes(key))) reject('Invalid assessment model')
        assessmentModel = { provider: bounded(requestedModel.provider, 180, 'assessment provider'), model: bounded(requestedModel.model, 300, 'assessment model') }
      }
      const instructions = body.assessmentInstructions === undefined ? state.config.assessmentInstructions : body.assessmentInstructions
      if (typeof instructions !== 'string' || instructions.length > 6000) reject('Assessment instructions must be at most 6000 characters')
      next.config = { enabled: body.enabled, referenceSource: source, assessmentInterval, refreshMode, assessmentModel, assessmentInstructions: instructions.trim() }
      if ((state.config.enabled && !body.enabled) || source !== state.config.referenceSource) { next.pending = {}; next.attempts = {} }

    } else if (kind === 'rollback') {
      const target = state.history.find(row => row.revision === body.targetRevision)
      if (body.targetRevision !== 0 && !target) reject('Unknown target revision')
      next.pending = {}
      next.attempts = {}
      next.authorized = {}
      next.history = [...state.history, { revision: next.revision, kind, targetRevision: body.targetRevision,
        before: this.current(id)?.after ?? '', after: target?.after ?? '', behavior: target?.behavior ?? '',
        boundary: target?.boundary ?? '', reason: '用户回滚', evidence: target?.evidence ?? null, at: Date.now() }]
    } else reject('Unknown evolution operation')
    this.save(id, next)
    return this.view(id)
  }
  authorize(id, origin) {
    const state = this.record(id), key = scopeKey(origin)
    if ((state.authorized?.[key]?.origin.endSeq ?? -1) >= origin.endSeq) return
    this.save(id, { ...state, authorized: { ...state.authorized, [key]: { origin, reviewed: false } } })
  }
  authorizedTurn(id, session) {
    const state = this.record(id), key = scopeKey({ sessionId: session.id, sessionCreatedAt: session.header.createdAt })
    // Existing pending records were captured while this personality was bound to
    // a native turn. New records also capture that provenance with auto off.
    return state.authorized?.[key]?.origin ?? state.pending[key]?.at(-1) ?? null
  }
  manualAuthorization(id, origin) {
    const state = this.record(id), key = scopeKey(origin)
    if (digest(state.authorized?.[key]?.origin ?? state.pending[key]?.at(-1)) !== digest(origin)) return null
    const token = Object.freeze({})
    this.#manual.set(token, { id, generation: state.generation, key })
    return token
  }
  allowsManual(id, token, origin) {
    const grant = token && this.#manual.get(token)
    return !!grant && grant.id === id && grant.generation === this.record(id).generation && (!origin || grant.key === scopeKey(origin))
  }
  revokeManual(token) { this.#manual.delete(token) }
  enqueue(id, origin, { manual } = {}) {
    const state = this.record(id)
    const key = scopeKey(origin)
    const permitted = this.allowsManual(id, manual, origin)
    if ((!state.config.enabled && !permitted) ||
      ((state.observed[key] ?? -1) >= origin.endSeq && (!permitted || this.hasEvidence(id, origin)))) return
    const queue = state.pending[key] ?? []
    if (queue.some(ref => ref.endSeq === origin.endSeq)) return
    this.save(id, { ...state, pending: { ...state.pending, [key]: [...queue, origin] },
      authorized: { ...state.authorized, [key]: state.authorized?.[key]?.origin.endSeq === origin.endSeq
        ? state.authorized[key] : { origin, reviewed: false } },
      observed: { ...state.observed, [key]: origin.endSeq }, turnCounts: { ...state.turnCounts, [key]: (state.turnCounts[key] ?? 0) + 1 } })
  }
  batch(id, origin, { urgent = false, manual } = {}) {
    const state = this.record(id)
    const key = scopeKey(origin)
    const queue = state.pending[key] ?? []
    if (!urgent && queue.length < state.config.assessmentInterval) return []
    const fresh = [], retry = []
    for (const entry of queue) {
      const attempt = state.attempts[refKey(entry)]
      if (!attempt) fresh.push(entry)
      else if (this.allowsManual(id, manual, origin) || attempt.nextTurn <= state.turnCounts[key]) retry.push(entry)
    }
    // New evidence continues behind missing records, while due retries receive
    // a share of every bounded wake. On a large backlog, always try this turn.
    retry.sort((a,b) => state.attempts[refKey(a)].nextTurn - state.attempts[refKey(b)].nextTurn)
    const due = retry.slice(0, fresh.length ? 2 : 16)
    const room = 16 - due.length
    const selected = fresh.length <= room ? fresh : [...fresh.slice(0, room - 1), fresh.at(-1)]
    return [...due, ...selected]
  }
  defer(id, origin, reason, { record = true } = {}) {
    const state = this.record(id), key = scopeKey(origin)
    if (!state.pending[key]?.includes(origin)) return
    const token = refKey(origin)
    const count = (state.attempts[token]?.count ?? 0) + 1
    const nextTurn = (state.turnCounts[key] ?? 0) + (reason === 'assessment-rejected' ? Math.min(32, 4 * 2 ** Math.min(3, count - 1)) : Math.min(16, 2 ** Math.min(4, count - 1)))
    this.save(id, { ...state, attempts: { ...state.attempts, [token]: { reason, count, nextTurn } } })
    if (record) this.experience(id, { sessionId: origin.sessionId, refs: experienceRefs(origin), reason,
      status: ['assessment-rejected', 'source-error'].includes(reason) ? 'failed' : 'deferred', revision: state.revision })
  }
  hasEvidence(id, reference) {
    if (reference?.kind === 'original') {
      const state = this.record(id), authorized = state.authorized?.[scopeKey(reference)]
      return evidenceKeys(reference).some(key => state.reviewedEvidence?.[key]) ||
        (authorized?.origin.endSeq === reference.endSeq && authorized.reviewed === true)
    }
    return evidenceKeys(reference).some(key => this.record(id).reviewedEvidence?.[key])
  }
  finish(id, revision, batch, evidence, candidate, { partial = false, reviewed = [evidence], manual } = {}) {
    const origin = batch[0]
    const state = this.record(id)
    const key = scopeKey(origin)
    const queue = state.pending[key] ?? []
    if (state.revision !== revision || (!state.config.enabled && !this.allowsManual(id, manual, origin)) || !batch.length ||
      (partial ? batch.length > state.config.assessmentInterval : batch.length !== state.config.assessmentInterval) || batch.some(ref => !queue.includes(ref))) {
      this.experience(id, { sessionId: origin?.sessionId, refs: experienceRefs(evidence), revision: state.revision,
        status: 'rejected', reason: 'stale-growth-assessment' })
      return false
    }
    const pending = { ...state.pending }
    const included = new Set(batch)
    const rest = queue.filter(ref => !included.has(ref))
    const attempts = { ...state.attempts }
    for (const ref of batch) delete attempts[refKey(ref)]
    if (rest.length) pending[key] = rest
    else delete pending[key]
    const authorized = { ...state.authorized }
    if (authorized[key] && batch.some(ref => ref.endSeq === authorized[key].origin.endSeq)) authorized[key] = { ...authorized[key], reviewed: true }
    const next = { ...state, pending, attempts, authorized, reviewedEvidence: { ...state.reviewedEvidence, ...Object.fromEntries(reviewed.flatMap(evidenceKeys).map(key => [key, true])) } }
    const before = effectState(this.current(id)), refs = experienceRefs(evidence)
    const details = { sessionId: origin.sessionId, refs, revision: state.revision, before, after: before }
    if (candidate) {
      const value = validateChange(candidate)
      const previous = this.current(id)
      if (previous) value.before = previous.after
      if (previous && ['after', 'behavior', 'boundary'].every(key => previous[key] === value[key])) {
        this.save(id, next)
        this.experience(id, { ...details, status: 'unchanged', reason: 'same-self-understanding' })
        return false
      }
      next.revision++
      const after = effectState(value)
      next.history = [...state.history, { ...value, beforeState: before, afterState: after, revision: next.revision, kind: 'revision', at: Date.now(), evidence }]
      const result = { ...details, reason: value.reason, after, effectRevision: next.revision }
      this.experience(id, { ...result, status: 'candidate', result: 'auto-apply', resolved: true })
      try { this.save(id, next) }
      catch (error) {
        this.experience(id, { ...result, status: 'failed', reason: 'growth-save-failed' })
        throw error
      }
      this.experience(id, { ...result, status: 'applied', revision: next.revision })
      return true
    }
    this.save(id, next)
    this.experience(id, { ...details, status: 'unchanged', reason: 'no-grounded-change' })
    return false
  }
}
