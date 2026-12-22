import { replaySession } from 'dsh-prompt-assembler/session-reader'
import { createAssemblyBodyReader } from './body-references.js'

/** Replay the recorded cut through public DSH Session primitives, never attach it. */
export function createNativeRequestReader({ assemblies, sessionController, sessions, sessionData, resolveSourceName }) {
  const readBodies = createAssemblyBodyReader(sessionController, { resolveSourceName, deriveAtCut(inspection, cut) {
    const events = inspection.events.filter(event => event.seq <= cut)
    const replay = replaySession(sessions(), sessionData?.(), { ...inspection, events })
    return replay.deriveMessages()
  } })
  return { readBodies, async readActual(sessionId) {
    const summary = assemblies.list(sessionId).filter(row => row.nativeRequestRef || row.requestAssemblyRef).at(-1)
    if (!summary) return null
    const record = await readBodies(assemblies.get(sessionId, summary.id))
    const raw = record.requestAssembly ?? record.nativeRequest
    const request = raw ? { ...raw, metadata: { ...raw.metadata, ...(record.nativeProvenance ? { assembly: record.nativeProvenance } : {}) } } : null
    return { request, backend: record.nativeProvenance ? 'native' : raw?.metadata?.backend ?? raw?.metadata?.assembly?.backend ?? (record.nativeRequestRef ? 'native' : 'core'), recordKind: record.requestAssemblyRef ? 'request/assembly' : 'native-request-reference',
      seq: record.requestAssemblyRef?.seq ?? record.sessionRef.logCutSeq }
  } }
}
