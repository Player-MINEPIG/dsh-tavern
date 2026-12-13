import { readOriginalTurn, evidenceHash, diagnosticReference, diagnosticMessages } from './turn-assessment.js'

/** Resolve a saved reference only; the client never supplies coordinates, a source id, or text. */
export async function readRevisionEvidence(store, id, revision, inspectSession, signal) {
  const row = store.view(id).history.find(item => item.revision === revision)
  if (!row) throw Object.assign(new Error('Unknown personality revision'), { status: 404, code: 'EVOLUTION_REVISION_NOT_FOUND' })
  const refs = row.evidence?.items ?? [row.evidence]
  const results = []
  for (const ref of refs) results.push(await readReference(store, id, ref, inspectSession, signal))
  // Do not return the readable subset of a partially revoked batch as if it were complete.
  for (const item of results) {
    if (item.revalidate) {
      try { if (await item.revalidate() !== true) item.available = false }
      catch { item.available = false }
    }
  }
  const missing = results.find(r => !r.available || r.checkCurrent?.() === false)
  if (missing) return { available: false, text: null, kind: missing.kind, reason: missing.reason ?? 'source-version-unavailable' }
  return { available: true, kind: results[0].kind, text: results.map(r => r.text).join('\n\n') }
}

async function readReference(store, id, ref, inspectSession, signal, original = false) {
  const missing = reason => ({ available: false, kind: ref?.kind ?? null, text: null, reason })
  if (!ref) return missing('no-evidence')
  if (ref.kind === 'external') {
    const source = store.sources.get(ref.source)
    if (!source?.read || (source.supports && source.supports(id) !== true)) return missing('source-unavailable')
    let value
    try {
      value = await source.read({ personalityId: id, id: ref.id, version: ref.version, origin: structuredClone(ref.origin), signal })
      if (store.sources.get(ref.source) !== source || !value || value.id !== ref.id || value.version !== ref.version ||
        typeof value.text !== 'string' || value.text.length > 24000 || evidenceHash(value.text) !== ref.textHash ||
        value.checkCurrent?.() !== true) return missing('source-version-unavailable')
    } catch { return missing('source-unavailable') }
    return { available: true, kind: 'external', text: value.text, revalidate: value.revalidate?.bind(value), checkCurrent: () => store.sources.get(ref.source) === source && (!source.supports || source.supports(id) === true) && value.checkCurrent() === true }
  }
  if (typeof inspectSession !== 'function') return missing('session-unavailable')
  let record
  try { record = await inspectSession(ref.sessionId,signal) } catch { return missing('session-unavailable') }
  if (record?.meta?.id !== ref.sessionId || record.meta.createdAt !== ref.sessionCreatedAt || !Array.isArray(record.events)) return missing('session-unavailable')
  const session = { id: record.meta.id, header: record.meta, inheritedEventCount: record.inheritedEventCount,
    snapshotEvents: () => record.events }
  const end = record.events.find(e => e.seq === ref.endSeq)
  if (ref.kind === 'turn') {
    const current = diagnosticReference(session, end)
    if (!current || current.textHash !== ref.textHash || current.startSeq !== ref.startSeq) return missing('source-version-unavailable')
    const text = diagnosticMessages(record.events, ref.startSeq, ref.endSeq).map(e =>
      e.type.split('/')[0] + ': ' + ((e.data.message ?? e.data).content ?? []).filter(b => b.type === 'text').map(b => b.text).join('\n')
    ).join('\n\n')
    return text ? { available: true, text, turn: end.data.turn } : missing('no-evidence')
  }
  const turn = readOriginalTurn(session, ref)
  if (!turn) return missing('source-version-unavailable')
  const selectedTools = turn.tools?.filter(tool => ref.toolEvidence?.some(reference => reference.seq === tool.seq)) ?? []
  const users = original ? record.events.filter(e => ref.userSeqs.includes(e.seq))
    .map(e => (e.data.message ?? e.data).content.filter(b => b.type === 'text').map(b => b.text).join('\n')) : turn.users
  return { available: true, kind: 'original', turn: end.data.turn, text: [...users.map(t => `user: ${t}`), ...selectedTools.map(tool => `tool ${tool.name} (event ${tool.seq}): ${tool.text}`), `assistant: ${turn.assistant}`].join('\n\n') }
}

export async function experienceSource(store, entry, index, inspectSession) {
  if (!Number.isSafeInteger(index) || index < 0 || !entry.refs?.[index]) throw new TypeError('Invalid experience reference')
  const ref = entry.refs[index]
  const item = await readReference(store, entry.personalityId, ref, inspectSession, AbortSignal.timeout(10000), true)
  if (!item.available || (item.revalidate && await item.revalidate() !== true) || item.checkCurrent?.() === false) {
    throw Object.assign(new Error('Original evidence is unavailable or has changed.'), { status: 404, code: 'EXPERIENCE_SOURCE_UNAVAILABLE' })
  }
  if (ref.kind === 'external' && ref.origin?.kind === 'original') {
    const original = await readReference(store, entry.personalityId, ref.origin, inspectSession, AbortSignal.timeout(10000), true)
    if (item.checkCurrent?.() === false) throw Object.assign(new Error('Evidence changed.'), { status: 404, code: 'EXPERIENCE_SOURCE_UNAVAILABLE' })
    if (original.available) return { sessionId: ref.origin.sessionId, turn: original.turn, text: original.text + '\n\n[' + ref.source + ']\n' + item.text }
    // An external reference can still be valid after deletion or replacement
    // of the source conversation. Never open another session reusing its ID.
    return { text: item.text }
  }
  return { sessionId: ref.sessionId ?? ref.origin?.sessionId, turn: item.turn, text: item.text }
}
