import { nativeRequestProvenance } from './native-provenance.js'
import { digest, counts } from '../../prompt-metadata.js'
import { snapshotSessionEvents } from '../../session-events.js'
import { readFailureReference } from './failure-references.js'

export const messageText = message => (message?.content ?? []).filter(block => block.type === 'text').map(block => block.text).join('')
const contentHash = message => digest(message?.content ?? [])
const systemContext = message => message?.source?.form === 'snapshot'
  && (message.source.kind === 'runtime-context' || (message.source.kind === 'plugin'
    && message.source.plugin === '@deepseek-ai/dsh-system-prompt'))
const eventMessage = event => event?.type === 'system/message' ? event.data?.message
  : event?.type === 'user/message' ? event.data : null

function messageReference(event, kind) {
  const message = eventMessage(event)
  if (typeof message?.id !== 'string' || message.id === '') return null
  return { kind, eventSeq: event.seq, eventType: event.type, messageId: message.id,
    messageHash: contentHash(message), textHash: digest(messageText(message)) }
}

function matchesContextBody(message, sections) {
  const body = sections.map(part => part.text).join('\n\n')
  const delivered = messageText(message)
  if (delivered.endsWith(body)) return true
  const escaped = body.replace(/<\/system-reminder\s*>/gi, tag => `<\\${tag.slice(1)}`)
  return delivered.startsWith('<system-reminder>\n') && delivered.endsWith(`\n\n${escaped}\n</system-reminder>`)
}

// Incremental system updates can retain sections from several messages.
// Follow explicit attribution and ignore replacement notices between blocks.
function captureNamedSections(messages, references, sections) {
  const active = new Map()
  for (const [index, message] of messages.entries()) {
    const parts = message.source?.sections
    if (!Array.isArray(parts) || message.source.reset) active.clear()
    if (!Array.isArray(parts)) continue
    const offsets = []
    let offset = 0
    for (const block of message.content) {
      offsets.push(offset)
      if (block.type === 'text') offset += block.text.length
    }
    for (const part of parts) {
      active.delete(part.name)
      const block = message.content[part.contentIndex]
      if (!references[index] || part.state !== 'active' || block?.type !== 'text') continue
      const startUtf16 = offsets[part.contentIndex]
      active.set(part.name, {
        hash: digest(block.text),
        reference: { ...references[index], sourceSectionName: part.name, contentIndex: part.contentIndex,
          range: { startUtf16, endUtf16: startUtf16 + block.text.length } },
      })
    }
  }
  for (const section of sections) {
    const match = active.get(section.name)
    if (!match || match.hash !== section.hash) continue
    section.reference = match.reference
    section.offsetUtf16 = match.reference.range.startUtf16
  }
}

/** Capture only references verified against the current public model surface. */
export function captureBodyReferences(session, options, sections, contexts, verifiedSystemIndex) {
  const version = session?.header?.version ?? 0
  if (!session || !Number.isSafeInteger(session.seq) || session.seq < 1
    || ![0, 1, 2, 3, 4].includes(version) || session.header?.createdAt === undefined) return {}
  const sessionRef = { sessionId: session.id, sessionFormatVersion: version,
    sessionCreatedAt: session.header.createdAt, logCutSeq: session.seq - 1 }
  const events = snapshotSessionEvents(session)
  const bySeq = new Map(events.map(event => [event.seq, event]))
  const nodes = (session.surface?.nodes ?? []).map(seq => bySeq.get(seq)).filter(Boolean)
  const messages = options.messages ?? []
  const systems = typeof options.system === 'string'
    ? [{ role: 'system', content: [{ type: 'text', text: options.system }] }]
    : messages.filter(message => message.role === 'system')
  const systemMessageRefs = systems.map(message => {
    if (version < 3) {
      const event = events.findLast(item => item.type === 'request/header')
      const text = event?.data?.header?.system
      return typeof text === 'string' && text === messageText(message)
        ? { kind: 'request-header-system', eventSeq: event.seq, eventType: event.type, textHash: digest(text) } : null
    }
    const matches = nodes.filter(event => event.type === 'system/message'
      && (typeof message.id !== 'string' || event.data?.message?.id === message.id)
      && contentHash(event.data?.message) === contentHash(message))
    return matches.length === 1 ? messageReference(matches[0], 'system-message') : null
  })
  const systemRef = verifiedSystemIndex === null ? null : systemMessageRefs[verifiedSystemIndex]
  if (systems.some(message => Array.isArray(message.source?.sections))) {
    captureNamedSections(systems, systemMessageRefs, sections)
  } else if (systemRef) for (const section of sections) section.reference = { ...systemRef,
    range: { startUtf16: section.offsetUtf16, endUtf16: section.offsetUtf16 + section.utf16Units } }

  // Official context snapshots retain their named sections. Their user-message
  // body has an official prefix, so system-style offsets cannot address it.
  const contextEvent = nodes.findLast(event => event.type === 'user/message' && (event.data?.source?.kind === 'runtime-context'
    || event.data?.source?.plugin === '@deepseek-ai/dsh-system-prompt'))
  if (contextEvent) {
    const message = contextEvent.data
    const actual = messages.filter(item => item.role === 'user'
      && (typeof item.id !== 'string' || item.id === message.id)
      && contentHash(item) === contentHash(message))
    const reference = actual.length === 1 ? messageReference(contextEvent, 'context-section') : null
    // Admission can refresh facts after the assembly waterfall. Only the
    // durable snapshot observed in this exact request owns their final text.
    const admitted = message.source.sections
    if (reference && message.source.kind === 'runtime-context' && admitted === undefined && message.source.form === undefined) contexts.splice(0, contexts.length)
    if (reference && Array.isArray(admitted) && admitted.every(part => typeof part.name === 'string' && typeof part.text === 'string')
      && matchesContextBody(message, admitted)) {
      const previous = contexts.slice()
      contexts.splice(0, contexts.length, ...admitted.map((part, index) => {
        const hash = digest(part.text)
        const known = previous.find(value => value.name === part.name && value.hash === hash)
        return { ...(known ?? { provenance: 'official-runtime-context', sources: [] }), name: part.name, index, hash, ...counts(part.text) }
      }))
    }
    if (reference) for (const section of contexts) {
      const matches = (message.source.sections ?? []).flatMap((item, index) => item.name === section.name
        && typeof item.text === 'string' && digest(item.text) === section.hash ? [index] : [])
      if (matches.length === 1) section.reference = { ...reference,
        sourceSectionIndex: matches[0], sourceSectionName: section.name }
    }
  }
  return { sessionRef, systemMessageRefs }
}

function readReference(reference, sessionRef, events, cache, expectedHash) {
  if (!reference) return { error: 'unverified' }
  const event = events.get(reference.eventSeq)
  if (!Number.isSafeInteger(reference.eventSeq) || reference.eventSeq < 0
    || reference.eventSeq > sessionRef.logCutSeq || event?.type !== reference.eventType) return { error: 'event-unavailable' }
  let body = cache.get(event.seq)
  if (!body) {
    const message = eventMessage(event)
    const text = message ? messageText(message) : event.data?.header?.system
    body = { message, text, messageHash: message ? contentHash(message) : null,
      textHash: typeof text === 'string' ? digest(text) : null }
    cache.set(event.seq, body)
  }
  let text
  if (reference.kind === 'request-header-system') {
    if (event.type !== 'request/header' || sessionRef.sessionFormatVersion >= 3) return { error: 'identity-mismatch' }
    text = body.text
  } else {
    const message = body.message
    if (!message || message.id !== reference.messageId) return { error: 'identity-mismatch' }
    if (body.messageHash !== reference.messageHash) return { error: 'hash-mismatch' }
    text = body.text
    if (reference.kind === 'context-section') {
      if (event.type !== 'user/message' || !systemContext(message)) return { error: 'identity-mismatch' }
      if (body.textHash !== reference.textHash) return { error: 'hash-mismatch' }
      const part = message.source.sections?.[reference.sourceSectionIndex]
      if (part?.name !== reference.sourceSectionName) return { error: 'identity-mismatch' }
      text = part.text
    } else if (reference.kind !== 'system-message' || event.type !== 'system/message') {
      return { error: 'identity-mismatch' }
    } else if (reference.contentIndex !== undefined && !message.source?.sections?.some(part =>
      part.state === 'active' && part.name === reference.sourceSectionName && part.contentIndex === reference.contentIndex)) {
      return { error: 'identity-mismatch' }
    }
  }
  if (typeof text !== 'string') return { error: 'event-unavailable' }
  if (reference.kind !== 'context-section' && body.textHash !== reference.textHash) return { error: 'hash-mismatch' }
  if (reference.range) {
    const { startUtf16, endUtf16 } = reference.range
    if (!Number.isSafeInteger(startUtf16) || !Number.isSafeInteger(endUtf16)
      || startUtf16 < 0 || endUtf16 < startUtf16 || endUtf16 > text.length) return { error: 'range-mismatch' }
    text = text.slice(startUtf16, endUtf16)
  }
  if (expectedHash && digest(text) !== expectedHash) return { error: 'hash-mismatch' }
  return { text }
}

/** One cold inspection per detail; never resumes an Agent or reassembles text. */
export function createAssemblyBodyReader(sessionController, { deriveAtCut, resolveSourceName } = {}) {
  return async function readBodies(stored, signal = new AbortController().signal) {
    const record = structuredClone(stored)
    if (record.bodyStorage !== 'official-session') return record
    let inspection
    let error
    const ref = record.sessionRef ?? record.failureRef?.sessionRef
    if (!ref) error = 'unverified'
    else if (typeof sessionController?.inspect !== 'function') error = 'history-unavailable'
    else {
      try { inspection = await sessionController.inspect(record.sessionId, signal) }
      catch (failure) {
        error = failure?.name === 'ApiSessionNotFound' || failure?.constructor?.name === 'ApiSessionNotFound'
          || ['SESSION_NOT_FOUND', 'PLAY_SESSION_NOT_FOUND'].includes(failure?.code) ? 'history-unavailable' : 'history-read-failed'
      }
    }
    readFailureReference(record, inspection, error)
    if (!error) {
      const meta = inspection?.meta
      if (meta?.version !== ref.sessionFormatVersion) error = 'format-mismatch'
      else if (meta.id !== record.sessionId || ref.sessionId !== record.sessionId
        || meta.createdAt !== ref.sessionCreatedAt) error = 'session-mismatch'
      else if (!Number.isSafeInteger(ref.logCutSeq) || ref.logCutSeq < 0
        || (inspection.events?.at(-1)?.seq ?? -1) < ref.logCutSeq) error = 'cut-unavailable'
    }
    const events = new Map((inspection?.events ?? []).map(event => [event.seq, event]))
    if (record.requestAssemblyRef) {
      const event = events.get(record.requestAssemblyRef.seq)
      if (!error && event?.type === 'request/assembly' && digest(event.data) === record.requestAssemblyRef.hash) {
        record.requestAssembly = structuredClone(event.data)
        record.requestContentStatus = 'available'
      } else record.requestContentStatus = 'reference-unavailable'
    }
    delete record.nativeRequest
    delete record.nativeRequestError
    if (record.nativeRequestRef) {
      record.requestContentStatus = 'reference-unavailable'
      if (!error && record.nativeRequestRef.version === 1 && deriveAtCut) {
        try {
          const messages = await deriveAtCut(inspection, ref.logCutSeq)
          if (digest(messages) === record.nativeRequestRef.messagesHash) {
            record.nativeRequest = { messages: structuredClone(messages), metadata: { backend: 'native' } }
            record.requestContentStatus = 'available'
          } else record.nativeRequestError = 'hash-mismatch'
        } catch { record.nativeRequestError = 'derivation-unavailable' }
      } else record.nativeRequestError = error ?? 'derivation-unavailable'
    }
    const cache = new Map()
    let available = 0
    let missing = 0
    for (const part of [...record.sections ?? [], ...record.contexts ?? []]) {
      delete part.text
      const result = error ? { error } : readReference(part.reference, ref, events, cache, part.hash)
      if (result.error) { part.contentStatus = 'reference-unavailable'; part.referenceError = result.error; missing++ }
      else { part.text = result.text; part.contentStatus = 'available'; available++ }
    }
    delete record.systemMessages
    if (record.systemMessageRefs?.length) {
      const systems = record.systemMessageRefs.map(reference => error ? { error } : readReference(reference, ref, events, cache))
      if (systems.every(result => !result.error)) record.systemMessages = systems.map(result => result.text)
      else if (!record.requestAssembly && !record.nativeRequest) record.requestContentStatus = 'reference-unavailable'
    }
    if (error) record.referenceError = error
    if (record.contentStatus !== 'assembly-unavailable' && record.contentStatus !== 'omitted-size-limit') {
      record.contentStatus = available > 0 && missing === 0 ? 'available'
        : available > 0 ? 'partially-available' : 'reference-unavailable'
    }
    delete record.nativeProvenance
    if (!error) {
      const provenance = nativeRequestProvenance(record, record.requestAssembly ?? record.nativeRequest, { resolveSourceName })
      if (provenance) record.nativeProvenance = provenance
    }
    return record
  }
}
