import { createElement as h, useEffect, useId, useRef, useState } from 'react'
import { CLIENT_REFRESH_EVENT } from '../../identity.js'
import { translate as t, getClientUiSettings } from './i18n.js'
import { resourceApi } from './resource-api.js'
import { wheelWord } from './personality-mood-wheel.js'
import { experienceGroups, experienceSources, relatedExperiences } from './personality-experiences-model.js'

import { ExperienceSchedule } from './experience-schedule.js'

const path = '/personalities/experiences'
const date = at => Number.isFinite(at) ? new Date(at).toLocaleString(getClientUiSettings().locale) : t('experiences.unknown')
const statusKeys = new Set(['applied','unchanged','skipped','failed','pending','rejected','candidate','deferred'])
const status = value => t(`experiences.status.${statusKeys.has(value) ? value : 'unknown'}`)
const button = (label, onClick, disabled = false, primary = false) => h('button', { type: 'button', className: 'dcc-button' + (primary ? ' dcc-primary' : ''), onClick, disabled }, t(label))
const reasonCodes = new Set(["selection-or-revision-changed", "automatic-disabled", "manual-mood-active", "unrelated-repair", "no-meaningful-change", "repair-or-clarification", "automatic-assessment", "no-completed-human-turn", "repeated-pending-event", "host-stopped", "assessment-failed", "reference-unavailable", "source-error", "original-unavailable", "source-version-unavailable", "assessment-rejected", "stale-growth-assessment", "same-self-understanding", "growth-save-failed", "no-grounded-change", "manual-edit", "resource-import", "resource-bind", "resource-binding", "growth-waiting", "whole-revision-rollback", "growth-effect-unavailable", "growth-effect-not-withdrawn", "growth-field-changed", "growth-dependent-revision", "revision-changed", "already-reviewed", "assessment-budget", "repeated-event", "PERSONALITY_ASSESSMENT_SCHEMA", "INVALID_EVOLUTION"])
const reason = value => reasonCodes.has(value) ? t('experiences.reason.' + value) : value
const moodName = mood => mood.family ? wheelWord(mood.family,mood.intensity,mood.variant) : mood.feeling
const moodSummary = value => Array.isArray(value) ? value.map(mood => `${moodName(mood)} ${mood.intensity}/${mood.family ? 3 : 5}`).join(' · ') || t('experiences.neutral') : null
const title = item => {
  if (item.type === 'mood' && item.status === 'applied' && Array.isArray(item.before) && Array.isArray(item.after)) return `${moodSummary(item.before)} → ${moodSummary(item.after)}`
  if (item.type === 'growth' && item.status === 'applied') return (typeof item.after === 'string' ? item.after : item.after?.after) || reason(item.reason) || t('experiences.noReason')
  return reason(item.reason) || t('experiences.noReason')
}
function Value({ value }) {
  if (value == null) return h('p', { className: 'dcc-note' }, t('experiences.unknown'))
  if (Array.isArray(value)) return value.length ? h('ul', { className: 'dtv-experience-value-list' }, value.map((entry,index) => h('li', { key: index }, h(Value, { value: entry })))) : h('p', { className: 'dcc-note' }, t('personality.noMood'))
  if (typeof value !== 'object') return h('p', null, String(value) || t('common.none'))
  if (value.family || value.feeling) return h('div', null,
    h('strong', null, value.family ? wheelWord(value.family,value.intensity,value.variant) : value.feeling),
    h('p', { className: 'dcc-note' }, t('experiences.intensity', { intensity: value.intensity, max: value.family ? 3 : 5 })),
    value.reason && h('p', null, reason(value.reason)))
  const fields = { after: 'personality.after', before: 'personality.before', behavior: 'personality.behavior', boundary: 'personality.boundary', personality: 'character.field.personality', description: 'character.field.description', reason: 'personality.reason', moods: 'experiences.mood', manual: 'experiences.manual', event: 'experiences.automatic' }
  const entries = Object.entries(value).filter(([key]) => fields[key])
  return entries.length ? h('dl', null, entries.map(([key,entry]) => h('div', { key }, h('dt', null, t(fields[key])), h('dd', null, h(Value, { value: entry }))))) : h('p', { className: 'dcc-note' }, t('experiences.unknown'))
}
function Values({ before, after }) {
  return h('div', { className: 'dtv-experience-values' }, ...[['before', before], ['after', after]].map(([key,value]) => h('div', { key },
    h('strong', null, t('experiences.' + key)), h(Value, { value }))))
}
export function ExperiencePreview({ preview, busy, cancel, confirm }) {
  return h('section', { className: 'dtv-experience-preview', 'aria-label': t('experiences.preview'), tabIndex: -1 },
    h('h3', null, t(preview.action === 'restore' ? 'experiences.restoreTitle' : 'experiences.undoTitle')),
    h(Values, preview),
    preview.blocked && h('p', { role: 'alert', className: 'dcc-status', 'data-error': true }, reason(preview.blocked)),
    h('h4', null, t('experiences.affected')),
    preview.affected?.length ? h('ul', null, preview.affected.map(item => h('li', { key: item.id }, reason(item.reason) || item.id))) : h('p', null, t('experiences.noAffected')),
    Boolean(preview.cards?.length) && h('p', null, t('experiences.sharedCards', { cards: preview.cards.join(', ') })),
    h('p', { className: 'dcc-note' }, t('experiences.futureOnly')),
    h('div', { className: 'dcc-actions' }, button('common.cancel', cancel, busy), button(preview.action === 'restore' ? 'experiences.confirmRestore' : 'experiences.confirmUndo', confirm, busy || Boolean(preview.blocked), true)))
}
export function PersonalityExperiences({ sessionId, personalityId, initialScope = personalityId ? 'personality' : 'session', openSession, close }) {
  const [scope, setScope] = useState(initialScope)
  const [card, setCard] = useState(personalityId ?? '')
  const [items, setItems] = useState([])
  const [cursor, setCursor] = useState(null)
  const [filters, setFilters] = useState({ type: '', diagnostics: false, session: '', from: '', to: '', order: 'event' })
  const [selected, setSelected] = useState(null)
  const [lane, setLane] = useState(null)
  const inspect = (id,type) => { setSelected(id); setLane(type); setPreview(null); setSource(null); setNotice('') }
  useEffect(() => { if (lane) detail.current?.focus() }, [selected,lane])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [preview, setPreview] = useState(null)
  const [source, setSource] = useState(null)
  const [visited, setVisited] = useState(false)
  const [notice, setNotice] = useState('')
  const life = useRef(0), lock = useRef(false), detail = useRef(null), sourceNode = useRef(null), previewNode = useRef(null)
  const sourceTitle = useId()
  const previousTarget = useRef(null)
  const target = scope === 'session' ? sessionId && `sessionId=${encodeURIComponent(sessionId)}` : card && `personalityId=${encodeURIComponent(card)}`
  useEffect(() => {
    const generation = ++life.current, controller = new AbortController()
    if (previousTarget.current !== target) {
      setItems([]); setCursor(null); setLoaded(false); setSelected(null); setLane(null)
      previousTarget.current = target
    }
    setPreview(null); setSource(null)
    if (!target) { setLoaded(true); return }
    setBusy(true)
    resourceApi(`${path}?${target}&limit=100`, { signal: controller.signal }).then(result => {
      if (generation !== life.current) return
      setItems(result.items); setCursor(result.nextCursor ?? null); setLoaded(true)
    }).catch(failure => { if (!controller.signal.aborted && generation === life.current) setError(failure.message) })
      .finally(() => { if (generation === life.current) setBusy(false) })
    return () => { ++life.current; controller.abort() }
  }, [target, refresh])
  useEffect(() => {
    const reload = () => setRefresh(value => value + 1)
    window.addEventListener(CLIENT_REFRESH_EVENT, reload)
    return () => window.removeEventListener(CLIENT_REFRESH_EVENT, reload)
  }, [])
  useEffect(() => { if (!card && items.length) setCard(items.find(item => item.personalityId)?.personalityId ?? '') }, [items, card])
  useEffect(() => { if (preview) previewNode.current?.focus() }, [preview])
  useEffect(() => { if (source) sourceNode.current?.focus() }, [source])
  const run = async operation => {
    if (lock.current) return
    lock.current = true; setBusy(true); setError('')
    const generation = life.current
    try { await operation(() => generation === life.current) }
    catch (failure) { if (generation === life.current) { setError(reason(failure.code) || failure.message); setPreview(null); if (failure.status === 409) setRefresh(value => value + 1) } }
    finally { lock.current = false; if (generation === life.current) setBusy(false) }
  }
  const more = () => run(async current => {
    const result = await resourceApi(`${path}?${target}&limit=100&beforeId=${encodeURIComponent(cursor)}`)
    if (current()) { setItems(previous => [...previous, ...result.items.filter(item => !previous.some(row => row.id === item.id))]); setCursor(result.nextCursor ?? null) }
  })
  const groups = experienceGroups(items, filters), group = groups.find(row => row.id === selected) ?? groups[0]
  const related = group ? relatedExperiences(group, groups) : []
  const cards = [...new Set([card, ...items.map(item => item.personalityId)].filter(Boolean))]
  const sessions = [...new Set(items.flatMap(item => [item.sessionId, ...experienceSources(item).map(ref => ref.sessionId)]).filter(Boolean))]
  const change = (key, value) => { setFilters(previous => ({ ...previous, [key]: value })); setPreview(null); setSource(null); setNotice(''); setLane(null) }
  const readSource = (item, index) => run(async current => {
    const result = await resourceApi(`${path}/source`, { method: 'POST', body: JSON.stringify({ id: item.id, index }) })
    if (current()) { setSource({ ...result, itemId: item.id }); setPreview(null) }
  })
  const prepare = item => run(async current => {
    const result = await resourceApi(`${path}/preview`, { method: 'POST', body: JSON.stringify({ id: item.id }) })
    if (current()) { setPreview({ ...result, id: item.id }); setSource(null) }
  })
  const apply = () => run(async current => {
    await resourceApi(`${path}/apply`, { method: 'POST', body: JSON.stringify({ id: preview.id, token: preview.token }) })
    if (current()) { setNotice(t(preview.action === 'restore' ? 'experiences.restored' : 'experiences.undone')); setPreview(null); setRefresh(value => value + 1); window.dispatchEvent(new Event(CLIENT_REFRESH_EVENT)) }
  })
  const visit = async id => {
    try { await openSession(id); setVisited(true) } catch (failure) { setError(failure.message) }
  }
  const filterSelect = (key, label, choices) => h('label', { className: 'dcc-field' }, t(label), h('select', { className: 'dcc-select', value: filters[key], onChange: event => change(key, event.target.value) }, choices.map(([value, text]) => h('option', { key: value, value }, text))))
  return h('section', { className: 'dcc-panel dtv-experiences', 'aria-label': t('experiences.title') },
    h('header', { className: 'dcc-header' }, h('h2', { className: 'dcc-title' }, t('experiences.title')), button('common.refresh', () => { setError(''); setNotice(''); setRefresh(value => value + 1) }, busy), close && h('button', { type: 'button', className: 'dcc-close', onClick: close, 'aria-label': t('panel.close', { title: t('experiences.title') }) }, '×')),
    h('div', { className: 'dcc-body' },
      h('nav', { className: 'dtx-scopes', 'aria-label': t('experiences.scope') },
        ...['session','personality'].map(value => h('button', { key: value, className: 'dcc-button', type: 'button', 'aria-pressed': scope === value, disabled: busy || (value === 'session' ? !sessionId : !card), onClick: () => { setScope(value); setLane(null) } }, t('experiences.' + value)))),
      h('details', { className:'dtx-options' },
      h('summary',null,t('experiences.filters')),
      h('p', { className: 'dcc-note' }, t(scope === 'session' ? 'experiences.sessionHelp' : 'experiences.personalityHelp')),
      filters.order === 'event' && items.some(item => !Number.isFinite(item.occurredAt)) && h('p', { className: 'dcc-note' }, t('experiences.unknownEventTime')),
      !target && h('p', { role: 'status' }, t('experiences.noTarget')),
      cards.length > 1 && h('label', { className: 'dcc-field' }, t('nav.personality'), h('select', { className: 'dcc-select', value: card, disabled: busy, onChange: event => setCard(event.target.value) }, cards.map(id => h('option', { key: id, value: id }, items.find(item => item.personalityId === id)?.personalityName || id)))),
      h('div', { className: 'dtv-experience-filters' },
        filterSelect('type', 'experiences.type', [['',t('experiences.all')],['mood',t('experiences.mood')],['growth',t('experiences.growth')]]),
        filterSelect('session', 'experiences.sessionFilter', [['',t('experiences.all')],...sessions.map(id => [id,id])]),
        filterSelect('order', 'experiences.order', [['event',t('experiences.eventTime')],['effective',t('experiences.effectiveTime')]]),
        ...['from','to'].map(key => h('label', { key, className: 'dcc-field' }, t('experiences.' + key), h('input', { type: 'date', className: 'dcc-input', value: filters[key], onChange: event => change(key,event.target.value) })))),
      ),
      h('label', { className: 'dcc-check dtx-diagnostics', title:t('experiences.diagnostics') }, h('input', { type: 'checkbox', checked: filters.diagnostics, onChange: event => change('diagnostics',event.target.checked) }), t('experiences.showDiagnostics')),
      error && h('p', { role: 'alert', className: 'dcc-status', 'data-error': true }, error),
      h('p', { className: 'dcc-note', role: 'status' }, busy ? t('common.loading') : notice),
      visited && h('div', { className: 'dcc-status' }, t('experiences.kept'), sessionId && button('experiences.returnSession', () => visit(sessionId))),
      h(ExperienceSchedule, { key: JSON.stringify([target,filters]), groups, selected, active: !lane || !group,
        choose: inspect, title, summary: item => {
          const changed = Array.isArray(item.after) && item.after.find(value => !item.before?.some(old => old.family === value.family && old.updatedAt === value.updatedAt && old.reason === value.reason))
          return changed?.reason || (item.status === 'applied' ? reason(item.reason) : item.personalityName)
        }, label: item => item.revoked ? t('experiences.revoked') : item.review ? t('experiences.review') : item.faded ? t('experiences.expired') : status(item.status),
        empty: loaded && t('experiences.empty'), more: cursor && button('experiences.more', more, busy) }),
      lane && group && h('section', { ref: detail, tabIndex: -1, className: 'dtv-experience-detail', 'aria-label': t('experiences.detail') },
          h('div',{className:'dtx-return'},button('experiences.toScale',()=>{setLane(null);setSource(null);setPreview(null)}),h('time',null,date(group.at))),
          group.items.toSorted((a,b)=>Number(b.type===lane)-Number(a.type===lane)).map(item => h('article', { key: item.id, className: 'dtv-experience-impact' },
            h('h4', null, t('experiences.' + item.type), ' · ', item.personalityName || item.personalityId),
            h('p', null, reason(item.reason) || t('experiences.noReason')),
            h('p', { className: 'dcc-note' }, item.revoked ? t('experiences.revoked') : status(item.status), item.review && ' · ' + t('experiences.review')),
            (item.before != null || item.after != null) && h(Values, { before: item.before, after: item.after }),
            h('p', { className: 'dcc-note' }, t('experiences.assessedAt', { at: date(item.at) })),
            h('p', { className: 'dcc-note' }, t('experiences.delivery'), ': ', item.delivery ? t('experiences.deliveredAt', { session: item.delivery.sessionId ?? '—', turn: item.delivery.turn ?? '—', step: item.delivery.step ?? '—', at: date(item.delivery.at) }) : t('experiences.unverified')),
            h('p', { className: 'dcc-note' }, t('experiences.deliveryHelp')),
            item.faded && h('p', { className: 'dcc-note' }, t('experiences.faded')),
            h('h4', null, t('experiences.sources')),
            (item.refs ?? []).length ? item.refs.map((ref,index) => h('div', { key: index }, h('button', { type: 'button', className: 'dcc-button', disabled: busy, onClick: () => readSource(item,index) }, t('experiences.readSource', { session: (ref.kind === 'external' ? ref.origin : ref)?.sessionId ?? ref.source ?? t('experiences.unknown'), start: (ref.kind === 'external' ? ref.origin : ref)?.startSeq ?? '—', end: (ref.kind === 'external' ? ref.origin : ref)?.endSeq ?? '—' })))) : h('p', { className: 'dcc-note' }, t('experiences.noSource')),
            item.canUndo && button(item.revoked ? 'experiences.restore' : 'experiences.undo', () => prepare(item), busy),
            Boolean(item.operations?.length) && h('details', null, h('summary', null, t('experiences.operations')), h('ul', null, item.operations.map((op,index) => h('li', { key: index }, date(op.at), ' · ', op.action === 'undo' ? t('experiences.revoked') : op.action === 'restore' ? t('experiences.restored') : op.action)))))),
          Boolean(related.length) && h('nav', { className: 'dtv-experience-related', 'aria-label': t('experiences.related') },
            h('h4', null, t('experiences.related')),
            h('p', { className: 'dcc-note' }, t('experiences.sharedEvidence')),
            related.map(other => h('button', { key: other.id, type: 'button', className: 'dcc-button', onClick: () => inspect(other.id,other.items[0].type) }, other.items.map(title).join(' / '))))
        ),
      source && h('section', { ref: sourceNode, tabIndex: -1, className: 'dtv-experience-preview', 'aria-labelledby': sourceTitle }, h('h3', { id: sourceTitle }, t('experiences.sourcePreview')),
        h('p', null, t('experiences.sourceLocation', { session: source.sessionId ?? '—', turn: source.turn ?? t('experiences.unknown') })),
        h('pre', { className: 'dtv-experience-original' }, source.text),
        h('p', { className: 'dcc-note' }, t('experiences.openHelp')),
        h('div', { className: 'dcc-actions' }, button('experiences.back', () => setSource(null)), openSession && source.sessionId && button('experiences.openSession', () => visit(source.sessionId)))),
      preview && h('div', { ref: previewNode, tabIndex: -1 }, h(ExperiencePreview, { preview, busy, cancel: () => setPreview(null), confirm: apply }))))
}

export async function openExperienceSource(ctx, sessionId) {
  await ctx.uiWorkspace.openSession(sessionId)
  ctx.get?.('uiConversation')?.binding(sessionId)?.activate('chat')
}

function SessionExperiences({ sessionId, actions, openSource, activateChat }) {
  // The slot can be mounted in a secondary pane. Its session owns this view.
  const visit = id => {
    if (id !== sessionId) return openSource(id)
    activateChat(id)
    actions.setView('chat')
  }
  return h('div', { className: 'dtv-experience-view' },
    h(PersonalityExperiences, { key: sessionId, sessionId, initialScope: 'session', openSession: visit }))
}

export function registerExperienceView(ctx, findConversationStore) {
  ctx.slots.inject('conversation.view', () => ctx.slots.register({
    name: 'conversation.view',
    id: 'tavern-experiences',
    order: 21,
    label: () => t('experiences.tab'),
    store: findConversationStore(ctx.slots),
    inject: () => ({
      openSource: id => openExperienceSource(ctx,id),
      activateChat: id => ctx.get?.('uiConversation')?.binding(id)?.activate('chat'),
    }),
  }, SessionExperiences))
}
