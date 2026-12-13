// Stable source coordinates identify an experience; identical wording never does.
export function experienceSources(item) {
  return (item.refs ?? []).map(ref => ref.kind === 'external' ? ref.origin : ref).filter(Boolean)
}
export function experienceGroups(items, { type = '', diagnostics = false, session = '', from = '', to = '', order = 'event' } = {}) {
  const groups = new Map()
  for (const item of items) {
    if (type && item.type !== type) continue
    if (!diagnostics && item.status !== 'applied') continue
    const sources = experienceSources(item)
    if (session && item.sessionId !== session && !sources.some(ref => ref.sessionId === session)) continue
    const at = order === 'effective' ? item.appliedAt ?? item.at : item.occurredAt ?? item.at
    if (from && at < new Date(from + 'T00:00:00').getTime()) continue
    if (to && at >= new Date(to + 'T00:00:00').getTime() + 86400000) continue
    const coordinates = sources.map(ref => [ref.sessionId, ref.sessionCreatedAt, ref.startSeq, ref.endSeq])
    const hasCoordinates = sources.length && sources.every(ref => ref.sessionId && ref.startSeq != null && ref.endSeq != null)
    const identity = item.experienceId ?? (hasCoordinates ? JSON.stringify(coordinates.toSorted((a,b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))) : item.id)
    const key = order === 'effective' ? JSON.stringify([identity,at]) : identity
    if (!groups.has(key)) groups.set(key, { id: key, at, items: [] })
    const group = groups.get(key)
    group.items.push(item)
    group.at = Math.min(group.at, at)
  }
  return [...groups.values()].toSorted((a,b) => b.at - a.at || a.id.localeCompare(b.id))
}

export function relatedExperiences(group, groups) {
  const coordinates = item => experienceSources(item)
    .filter(ref => ref.sessionId && ref.startSeq != null && ref.endSeq != null)
    .map(ref => JSON.stringify([ref.sessionId, ref.sessionCreatedAt, ref.startSeq, ref.endSeq]))
  const sources = new Set(group.items.flatMap(coordinates))
  return groups.filter(other => other.id !== group.id && other.items.some(item => coordinates(item).some(key => sources.has(key))))
}
