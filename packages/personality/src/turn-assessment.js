import { createHash } from 'node:crypto'

const MAX_INPUT_CHARS = 24000
const assessmentFailure = (code, message) => Object.assign(new Error(message), { code })

const textOf = message => (message?.content ?? []).filter(b => b.type === 'text').map(b => b.text).join('\n')

// RC1 escapes "&" and "<" in bodies. Only one non-self message can be
// attributed without the live dispatcher's trigger. Keep quotes out of evidence.
function nativeRelayText(raw) {
  const message = raw.trim().replace(/^<im-chat [^<>]*\/>\s*/, '')
  const match = /^<im-message seq="\d+" from="[^"<>]+" time="\d\d:\d\d"(?: quote(?:-from|-text)?="[^"<>]*")*>([^<]*)<\/im-message>$/.exec(message)
  if (!match || !match[1].trim()) return null
  return match[1].replaceAll('&lt;', '<').replaceAll('&amp;', '&')
}

// DSH relays ordinary IM text and structured group deliveries through the same
// source. In a group envelope only the trigger is current speech: background
// and a bot's own startTopic must never become human evidence.
function humanText(data, raw) {
  const message = data.message ?? data
  const source = message.source ?? data.source
  if (source?.kind === 'user') return raw
  if (source?.kind !== 'im' || source.form !== 'relay') return null
  if (/^\s*<im-(?:chat|message)\b/.test(raw)) return nativeRelayText(raw)
  const start = raw.search(/(?:^|\n)\s*\{\s*"(?:background|trigger)"\s*:/)
  if (start < 0) return raw.trim() && !/<im-(?:chat|message)\b/.test(raw) ? raw : null
  try {
    const { background, trigger } = JSON.parse(raw.slice(start))
    if (!Array.isArray(background) || !trigger?.sender || Object.hasOwn(trigger, 'startTopic')) return null
    return typeof trigger.text === 'string' && trigger.text.trim() ? trigger.text : null
  } catch { return null }
}

function toolObservations(rows, turn, budget) {
  const calls = new Map(), results = []
  for (const row of rows) {
    if (row.data?.turn !== turn) continue
    if (row.type === 'tool/call') calls.set(row.data.callId, { seq: row.seq, name: row.data.name })
    if (row.type !== 'tool/result' || row.surfaceOp !== 'append' || results.length >= 4 || budget < 1) continue
    const message = row.data.message, call = calls.get(message?.source?.callId)
    if (!call || typeof call.name !== 'string') continue
    const text = (message.content ?? []).filter(block => block.type === 'text').map(block => block.text.slice(0, 1200)).join('\n').slice(0, Math.min(1200, budget))
    if (!text.trim()) continue
    budget -= text.length
    results.push({ seq: row.seq, callSeq: call.seq, name: call.name, text,
      hash: evidenceHash([call.name, message.isError === true, row.data.error?.code ?? null, text]) })
  }
  return results
}

/** Only completed, non-inherited human turns authorize background personality work. */
export function completedHumanTurn(session, end) {
  if (end?.type !== 'turn/end' || end.data?.reason?.kind !== 'completed' || !Number.isSafeInteger(end.seq)) return null
  const events = session.snapshotEvents()
  if (session.header?.id !== session.id || !['string','number'].includes(typeof session.header.createdAt)) return null
  const turn = end.data.turn
  const start = events.findLast(e => e.type === 'turn/start' && e.data.turn === turn && e.seq < end.seq)
  if (!start || start.seq < (session.inheritedEventCount ?? 0)) return null
  const rows = events.filter(e => e.seq > start.seq && e.seq < end.seq)
  const reply = rows.findLast(e => e.type === 'assistant/message' && e.data?.turn === turn)
  if (!reply || reply.data.interrupted || reply.data.message?.content.some(b => b.type === 'tool-call')) return null
  const users = rows.filter(e => e.seq < reply.seq && e.type === 'user/message')
    .map(e => {
      const raw = textOf(e.data.message ?? e.data)
      return { seq: e.seq, raw, text: humanText(e.data, raw) }
    })
    .filter(e => e.text !== null)
  if (!users.length) return null
  const route = events.findLast(e => e.seq < end.seq && e.type === 'request/header')?.data?.header?.config
    ?? events.findLast(e => e.seq < end.seq && e.type === 'request/context')?.data
  if (!route?.provider || !route?.model) return null
  const assistant = textOf(reply.data.message), texts = users.map(e => e.text)
  if (!assistant || !texts.some(Boolean) || texts.reduce((n,t) => n + t.length,assistant.length) > MAX_INPUT_CHARS) return null
  const tools = toolObservations(rows, turn, MAX_INPUT_CHARS - texts.reduce((n,t) => n + t.length,assistant.length))
  return { origin: { kind: 'original', ...(Number.isFinite(start.time) ? { occurredAt: start.time } : {}), sessionId: session.id, sessionCreatedAt: session.header.createdAt, startSeq: start.seq, endSeq: end.seq,
    // Keep the durable envelope in the hash for replay and external evidence joins.
    userSeqs: users.map(e => e.seq), assistantSeq: reply.seq, textHash: evidenceHash([users.map(e => e.raw), assistant]),
    ...(tools.length ? { toolEvidence: tools.map(({text,...ref}) => ref) } : {}) }, users: texts, assistant,
    ...(tools.length ? { tools } : {}), provider: route.provider, model: route.model }
}

/** An auxiliary provider call leaves the foreground session log and request Trace untouched. */
export async function requestAssessment(llm, { turn, system, input, signal, purpose, modelSelection }) {
  const selected = modelSelection ?? turn
  if (!llm || !selected?.provider || !selected.model) throw assessmentFailure('PERSONALITY_ASSESSMENT_MODEL', 'Personality assessment model unavailable')
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(90000)])
  const route = { provider: selected.provider, model: selected.model, maxTokens: 1200 }
  // DSH orders supported reasoning efforts from least to greatest for this exact model.
  const call = llm.prepareCall ? await llm.prepareCall(route, deadline, (controls, model) => {
    const effort = model.reasoning?.efforts?.[0]?.id
    return effort === undefined ? controls : { ...controls, reasoningEffort: effort }
  }) : null
  const options = { ...(call?.config ?? route), sessionId: turn.origin.sessionId, purpose, system,
    messages: [{ role: 'user', content: [{ type: 'text', text: JSON.stringify(input) }] }], signal: deadline }
  let delta = '', final = '', finish
  for await (const part of (call ?? llm).stream(options)) {
    options.signal.throwIfAborted()
    if (part.type === 'block-end' && part.block?.type === 'text') final += part.block.text
    if (part.type === 'text-delta') delta += part.text
    if (delta.length > 16000 || final.length > 16000) throw assessmentFailure('PERSONALITY_ASSESSMENT_SIZE', 'Personality assessment response too large')
    if (part.type === 'finish') finish = part.reason
  }
  if (finish?.kind !== 'stop') {
    const kind = ({ 'max-tokens': 'MAX_TOKENS', aborted: 'ABORTED', error: 'PROVIDER_ERROR' })[finish?.kind] ?? 'INCOMPLETE'
    const providerCode = String(finish?.failure?.code ?? '').replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 60)
    throw assessmentFailure(`PERSONALITY_ASSESSMENT_${kind}`, `Assessment ended with ${kind}${providerCode ? ' (' + providerCode + ')' : ''}`)
  }
  const answer = (final || delta).trim()
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(answer)
  try { return JSON.parse(fenced ? fenced[1] : answer) }
  catch { throw assessmentFailure('PERSONALITY_ASSESSMENT_JSON', 'Assessment response was not JSON') }
}

export const evidenceHash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')

/** Match the exact historical user and assistant text, not just a reused session or turn number. */
export function readOriginalTurn(session, ref) {
  if (!session || session.id !== ref.sessionId || session.header.createdAt !== ref.sessionCreatedAt) return null
  const end = session.snapshotEvents().find(e => e.seq === ref.endSeq)
  const turn = completedHumanTurn(session, end)
  if (!turn || turn.origin.textHash !== ref.textHash || turn.origin.startSeq !== ref.startSeq ||
    turn.origin.assistantSeq !== ref.assistantSeq || turn.origin.userSeqs.join(',') !== ref.userSeqs.join(',')) return null
  if (ref.toolEvidence?.some(tool => !turn.origin.toolEvidence?.some(current => evidenceHash(current) === evidenceHash(tool)))) return null
  return turn
}

// Diagnostic turns can lack a human trigger or a completed answer. They remain
// inspectable, but never authorize an assessment or become human evidence.
export function diagnosticReference(session, end) {
  if (!session?.header || session.header.id !== session.id || session.header.createdAt == null ||
    end?.type !== 'turn/end' || !Number.isSafeInteger(end.seq)) return null
  const rows = session.snapshotEvents()
  const start = rows.findLast(e => e.type === 'turn/start' && e.seq < end.seq && e.data.turn === end.data.turn)
  if (!start || start.seq < (session.inheritedEventCount ?? 0)) return null
  const messages = diagnosticMessages(rows, start.seq, end.seq)
  return { kind: 'turn', ...(Number.isFinite(start.time) ? { occurredAt: start.time } : {}), sessionId: session.id, sessionCreatedAt: session.header.createdAt,
    startSeq: start.seq, endSeq: end.seq, textHash: evidenceHash(messages.map(e => [e.seq, e.data.message ?? e.data])) }
}

export function diagnosticMessages(rows, start, end) {
  return rows.filter(e => e.seq > start && e.seq < end && ['user/message', 'assistant/message'].includes(e.type))
}
