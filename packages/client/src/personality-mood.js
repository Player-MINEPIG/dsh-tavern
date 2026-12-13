import { createElement as h, useEffect, useRef, useState } from 'react'
import { translate as t } from './i18n.js'
import { resourceApi } from './resource-api.js'
import { PersonalityMoodWheel, preserveMoodEntries, wheelWord } from './personality-mood-wheel.js'
import { CLIENT_REFRESH_EVENT } from '../../identity.js'

const empty = Object.freeze({ feeling: '', intensity: 3, reason: '' })
const collection = result => result.moods ?? (result.mood ? [result.mood] : [])
const legacyMood = result => collection(result).find(mood => !mood.family)

export function PersonalityMood({ sessionId, personalityId, loadModels }) {
  const [state, setState] = useState(null)
  const [draft, setDraft] = useState(empty)
  const [editing, setEditing] = useState(null)
  const [copyName, setCopyName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [models, setModels] = useState(null)
  const [modelError, setModelError] = useState('')
  const file = useRef(null)
  const scope = useRef(null)
  const snapshot = useRef(null)
  const identity = `${sessionId}\0${personalityId}`
  if (scope.current?.identity !== identity) scope.current = { identity, epoch: 0, writes: 0, lock: false }
  const owner = scope.current
  const current = epoch => scope.current === owner && owner.epoch === epoch
  const query = `/personality-mood?sessionId=${encodeURIComponent(sessionId)}&personalityId=${encodeURIComponent(personalityId)}`
  const read = signal => resourceApi(query, { signal })
  const receive = (result, resetDraft = false) => {
    if (result.personalityId !== personalityId) { snapshot.current = null; setState(null); setError(t('personality.bindingChanged')); return false }
    const next = { ...result, sessionId }
    snapshot.current = next; setState(next)
    if (resetDraft) {
      const mood = legacyMood(result)
      setDraft(mood ?? empty); setEditing(mood?.feeling ?? null)
    }
    return true
  }
  useEffect(() => {
    let active = true
    setModels(null); setModelError('')
    if (loadModels) Promise.resolve().then(loadModels).then(result => {
      if (!result.ok) throw new Error(result.error.message)
      if (active) { setModels(result.value); if (result.value.failures?.length) setModelError(t('personality.judgeCatalogPartial')) }
    }).catch(failure => { if (active) setModelError(failure.message) })
    return () => { active = false }
  }, [loadModels])
  useEffect(() => {
    const controller = new AbortController(), epoch = ++owner.epoch
    let timer, request = 0, initialized = false
    snapshot.current = null; setState(null); setDraft(empty); setEditing(null); setCopyName(''); setBusy(false); setError(''); setNotice('')
    const refresh = async () => {
      clearTimeout(timer)
      if (document.hidden) return
      const latest = ++request, generation = owner.writes
      try {
        const result = await read(controller.signal)
        if (!current(epoch) || controller.signal.aborted || request !== latest || generation !== owner.writes || owner.lock) return
        const resourceChanged = snapshot.current?.resourceId !== result.resourceId
        if (receive(result, !initialized || resourceChanged)) initialized = true
      } catch (failure) { if (current(epoch) && !controller.signal.aborted && request === latest) setError(failure.message) }
      finally { if (current(epoch) && !controller.signal.aborted && request === latest) timer = setTimeout(refresh, 3000) }
    }
    refresh()
    window.addEventListener(CLIENT_REFRESH_EVENT, refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      owner.epoch++; controller.abort(); clearTimeout(timer)
      window.removeEventListener(CLIENT_REFRESH_EVENT, refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [sessionId, personalityId])

  async function run(operation) {
    if (owner.lock || snapshot.current?.sessionId !== sessionId || snapshot.current?.personalityId !== personalityId) return
    const epoch = owner.epoch
    owner.lock = true; owner.writes++
    setBusy(true); setError(''); setNotice('')
    try { await operation(() => current(epoch)) }
    catch (failure) {
      if (!current(epoch)) return
      if (failure.status === 409) {
        try { const latest = await read(); if (current(epoch)) receive(latest) }
        catch { if (current(epoch)) { snapshot.current = null; setState(null) } }
      }
      if (current(epoch)) setError(failure.message)
    } finally {
      owner.lock = false
      if (current(epoch)) setBusy(false)
    }
  }
  async function post(fields, active) {
    if (!active()) return null
    const saved = snapshot.current
    return resourceApi('/personality-mood', { method: 'POST', body: JSON.stringify({ sessionId, personalityId, expectedRevision: saved.revision, expectedReplyRevision: saved.reply?.revision, ...fields }) })
  }
  const commit = (fields, { resetDraft = false, message } = {}) => run(async active => {
    const result = await post(fields, active)
    if (active() && result && receive(result, resetDraft) && message) setNotice(t(message))
  })
  const saveFree = () => {
    const mood = { feeling: draft.feeling.trim(), intensity: draft.intensity, reason: draft.reason.trim(), edited: true }
    if (state.moods) commit({ moods: [...preserveMoodEntries(collection(state).filter(item => item.family || item.feeling !== editing)), mood] }, { resetDraft: true })
    else commit({ mood }, { resetDraft: true })
  }
  const clearFree = feeling => {
    if (state.moods) commit({ moods: preserveMoodEntries(collection(state).filter(item => item.family || item.feeling !== feeling)) }, { resetDraft: true })
    else commit({ mood: null }, { resetDraft: true })
  }
  const bind = resourceId => commit({ action: 'bind', resourceId }, { resetDraft: true, message: 'personality.wheel.bound' })
  const importFile = input => run(async active => {
    if (input.size > 2 * 1024 * 1024 + 16 * 1024) throw new Error(t('personality.wheel.fileTooLarge'))
    const resource = JSON.parse(await input.text())
    if (!active()) return
    const result = await post({ action: 'import', resource, ...(copyName.trim() ? { name: copyName.trim() } : {}) }, active)
    if (active() && result && receive(result, true)) { setCopyName(''); setNotice(t('personality.wheel.imported')) }
  })
  const download = () => run(async active => {
    const { resourceId, revision } = snapshot.current
    const resource = await resourceApi(query + '&export=1&resourceId=' + encodeURIComponent(resourceId) + '&expectedRevision=' + encodeURIComponent(revision))
    if (!active() || snapshot.current?.resourceId !== resourceId) return
    const url = URL.createObjectURL(new Blob([JSON.stringify(resource)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url; link.download = (resource.name || 'mood').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-') + '.json'; link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  })
  const ready = state?.personalityId === personalityId && state.sessionId === sessionId
  const moods = ready ? collection(state) : []
  const freeMoods = moods.filter(mood => !mood.family)
  const resources = state?.resources ?? (state?.resourceId ? [{ id: state.resourceId, name: state.resourceName }] : [])
  const resourceLabel = resource => resources.filter(item => item.name === resource.name).length > 1 ? t('personality.wheel.resourceOption', { name: resource.name, id: (resource.id ?? resource.resourceId).slice(-8) }) : resource.name
  const modelValue = state?.assessmentModel ? JSON.stringify(state.assessmentModel) : ''
  const modelOptions = (models?.groups ?? []).flatMap(group => group.models.map(model => ({ value: JSON.stringify({ provider: group.id, model: model.id }), label: `${group.name} · ${model.name}` })))
  const missingModel = modelValue && !modelOptions.some(option => option.value === modelValue)
  return h('section', { className: 'dcc-card' },
    error && h('p', { role: 'alert', className: 'dcc-status', 'data-error': true }, error),
    notice && h('p', { role: 'status', className: 'dcc-status' }, notice),
    ready ? h('div', { className: 'dcc-detail-body' },
      h('label', { className: 'dcc-check' }, h('input', { type: 'checkbox', checked: state.automatic, disabled: busy, onChange: event => commit({ automatic: event.target.checked }) }), t('personality.automaticMood')),
      h('label', { className: 'dcc-field' }, t('personality.moodJudgeModel'),
        h('select', { className: 'dcc-select', value: modelValue, disabled: busy, onChange: event => commit({ assessmentModel: event.target.value ? JSON.parse(event.target.value) : null }) },
          h('option', { value: '' }, t('personality.moodJudgeFollowSession')),
          missingModel && h('option', { value: modelValue, disabled: true }, t('personality.judgeUnavailable', state.assessmentModel)),
          modelOptions.map(option => h('option', { key: option.value, value: option.value }, option.label)))),
      (!loadModels || modelError || !models) && h('p', { className: 'dcc-note', role: 'status' }, modelError || t(loadModels ? 'common.loading' : 'personality.judgeCatalogUnavailable')),
      h('p', { className: 'dcc-meta' }, moods.length ? moods.map(mood => mood.family ? wheelWord(mood.family, mood.intensity, mood.variant) : mood.feeling).join(' · ') : t('personality.noMood')),
      h('p', { className: 'dcc-note' }, t('personality.moodScope')),
      state.reply && h('div', { className: 'dcc-detail-body' },
        h('p', { role: 'status', className: 'dcc-note' }, t(state.reply.status === 'active' ? 'personality.moodReplyActive' : state.reply.skipNextReply ? 'personality.moodReplyPending' : 'personality.moodReplyScope')),
        h('button', { type: 'button', className: 'dcc-button', disabled: busy || state.reply.status === 'active', onClick: () => commit({ skipNextReply: !state.reply.skipNextReply }) }, t(state.reply.status === 'active' ? 'personality.skipMoodActive' : state.reply.skipNextReply ? 'personality.cancelSkipMood' : 'personality.skipMoodReply'))),
      state.resourceId && h('div', { className: 'dcc-detail-body' },
        h('label', { className: 'dcc-field' }, t('personality.wheel.resource'), h('select', { className: 'dcc-select', value: state.resourceId, disabled: busy, onChange: event => bind(event.target.value) },
          resources.map(resource => h('option', { key: resource.id ?? resource.resourceId, value: resource.id ?? resource.resourceId }, resourceLabel(resource))))),
        h('p', { className: 'dcc-note' }, t('personality.wheel.resourceHelp')),
        h('button', { type: 'button', className: 'dcc-button', disabled: busy, onClick: download }, t('personality.wheel.download'))),
      h(PersonalityMoodWheel, { key: state.resourceId ?? personalityId, moods, disabled: busy, onChange: next => commit({ moods: next }) }),
      h('details', { className: 'dcc-detail', open: freeMoods.length > 0 }, h('summary', null, t('personality.wheel.freeForm')),
        h('div', { className: 'dcc-detail-body' },
          freeMoods.length > 1 && h('div', { className: 'dcc-actions' }, freeMoods.map(mood => h('button', { key: mood.feeling, type: 'button', className: 'dcc-button', disabled: busy, 'aria-pressed': editing === mood.feeling, onClick: () => { setDraft(mood); setEditing(mood.feeling) } }, mood.feeling))),
          h('button', { type: 'button', className: 'dcc-button', disabled: busy, onClick: () => { setDraft(empty); setEditing(null) } }, t('personality.wheel.newFree')),
          h('label', { className: 'dcc-field' }, t('personality.feeling'), h('input', { className: 'dcc-input', maxLength: 80, disabled: busy, value: draft.feeling, onChange: event => setDraft({ ...draft, feeling: event.target.value }) })),
          h('label', { className: 'dcc-field' }, t('personality.intensity', { intensity: draft.intensity }), h('input', { type: 'range', min: 1, max: 5, disabled: busy, value: draft.intensity, onChange: event => setDraft({ ...draft, intensity: Number(event.target.value) }) })),
          h('label', { className: 'dcc-field' }, t('personality.moodReason'), h('textarea', { className: 'dcc-textarea', maxLength: 500, disabled: busy, value: draft.reason, onChange: event => setDraft({ ...draft, reason: event.target.value }) })),
          h('div', { className: 'dcc-actions' },
            h('button', { type: 'button', className: 'dcc-button dcc-primary', disabled: busy || !draft.feeling.trim() || !draft.reason.trim(), onClick: saveFree }, t('personality.setMood')),
            h('button', { type: 'button', className: 'dcc-button', disabled: busy || !editing, onClick: () => clearFree(editing) }, t('personality.clearMood'))))),
      state.resourceId && h('details', { className: 'dcc-detail' }, h('summary', null, t('personality.wheel.importCopy')),
        h('div', { className: 'dcc-detail-body' },
          h('label', { className: 'dcc-field' }, t('personality.wheel.copyName'), h('input', { className: 'dcc-input', maxLength: 200, value: copyName, disabled: busy, onChange: event => setCopyName(event.target.value) })),
          h('button', { type: 'button', className: 'dcc-button', disabled: busy, onClick: () => file.current?.click() }, t('common.importJson')),
          h('input', { ref: file, hidden: true, type: 'file', accept: '.json,application/json', 'aria-label': t('personality.wheel.file'), onChange: event => { const input = event.target.files?.[0]; event.target.value = ''; if (input) importFile(input) } }))))
      : !error && h('p', { role: 'status' }, t('common.loading')))
}
