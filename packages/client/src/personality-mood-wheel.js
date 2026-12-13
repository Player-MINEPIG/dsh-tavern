import { createElement as h, useEffect, useRef, useState } from 'react'
import { MOOD_FAMILIES } from '../../personality/src/mood-model.js'
import { translate as t } from './i18n.js'

const radii = [54, 113, 172, 232]
const centers = [0, 83.5, 142.5, 202]
const point = (radius, angle) => ({ x: 300 + radius * Math.cos(angle * Math.PI / 180), y: 300 + radius * Math.sin(angle * Math.PI / 180) })
const familyName = id => t('personality.wheel.family.' + id)
export const wheelWord = (family, intensity, variant = 'graded') => t('personality.wheel.word.' + (variant === 'graded' ? `${family}.${intensity}` : variant))

export const preserveMoodEntries = moods => moods.map(mood => ({ ...mood, edited: false }))

export function updateWheelMood(moods, family, patch) {
  const old = moods.find(mood => mood.family === family)
  if (patch.intensity === 0) return preserveMoodEntries(moods.filter(mood => mood.family !== family))
  const next = { family, variant: 'graded', reason: '', ...old, ...patch, edited: true }
  return old ? moods.map(mood => mood === old ? next : { ...mood, edited: false }) : [...preserveMoodEntries(moods), next]
}

function sectorPath(inner, outer, a, b) {
  const p = point(outer, a), q = point(outer, b), r = point(inner, b), s = point(inner, a)
  return `M ${p.x} ${p.y} A ${outer} ${outer} 0 0 1 ${q.x} ${q.y} L ${r.x} ${r.y} A ${inner} ${inner} 0 0 0 ${s.x} ${s.y} Z`
}

function MoodReason({ mood, disabled, onChange }) {
  const [draft, setDraft] = useState(mood.reason ?? '')
  const base = useRef(mood.reason ?? '')
  useEffect(() => {
    const previous = base.current
    setDraft(current => current === previous ? mood.reason ?? '' : current)
    base.current = mood.reason ?? ''
  }, [mood.reason])
  return h('details', { className: 'dcc-detail' },
    h('summary', null, t('personality.wheel.itemReason')),
    h('div', { className: 'dcc-detail-body' },
      h('label', { className: 'dcc-field' }, t('personality.moodReason'),
        h('textarea', { className: 'dcc-textarea', maxLength: 500, value: draft, disabled, onChange: event => setDraft(event.target.value) })),
      h('button', { type: 'button', className: 'dcc-button', disabled: disabled || draft.trim() === (mood.reason ?? ''), onClick: () => onChange(draft.trim()) }, t('personality.wheel.saveReason'))))
}

const css = `
.dtv-mood-wheel{display:grid;gap:10px}.dtv-mood-wheel-figure{position:relative;width:100%;max-width:460px;justify-self:center}.dtv-mood-wheel-svg{display:block;width:100%;touch-action:manipulation;-webkit-tap-highlight-color:transparent}.dtv-mood-wheel-svg:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#2677d9);outline-offset:2px}.dtv-mood-wheel-svg text{fill:var(--dsw-alias-label-primary,#283128);font-family:inherit;pointer-events:none}.dtv-mood-wheel-svg .dtv-wheel-label{font-size:23px;font-weight:600}.dtv-mood-wheel-svg .dtv-wheel-word{font-size:17px}.dtv-mood-wheel-center{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:18%;height:18%;border-radius:50%;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-secondary,#657064);border:1px solid var(--dsw-alias-border-l2,#cbd3c4);font:inherit;font-size:12px;padding:3px;cursor:pointer}.dtv-mood-wheel-row{border-top:1px solid var(--dsw-alias-border-l1,#d6dacf);padding-top:10px;display:grid;gap:8px}.dtv-mood-wheel-title{display:flex;justify-content:space-between;gap:8px;align-items:center}.dtv-mood-wheel-options{display:flex;gap:6px}.dtv-mood-wheel-option{display:flex;flex:1;gap:5px;min-width:0;align-items:center;justify-content:center;min-height:42px;border:1px solid var(--dsw-alias-border-l2,#cad3c4);border-radius:5px;padding:5px;font-size:12px;cursor:pointer}.dtv-mood-wheel-option:has(:checked){background:var(--dsw-alias-state-business-secondary,#e7efea);border-color:var(--dsw-alias-state-business-primary,#2677d9)}.dtv-mood-wheel-option span{display:flex;flex-direction:column;align-items:center;text-align:center}.dtv-mood-wheel-option small{font-size:10px;color:var(--dsw-alias-label-secondary,#657064)}.dtv-mood-wheel-option input{margin:0;flex-shrink:0}.dtv-mood-wheel-selected{display:flex;gap:6px;flex-wrap:wrap}.dtv-mood-wheel-selected span{padding:3px 7px;border:1px solid var(--dsw-alias-border-l2,#cad3c4);border-radius:4px;font-size:12px}.dtv-mood-resource-actions{display:flex;gap:7px;flex-wrap:wrap}
`

export function PersonalityMoodWheel({ moods, disabled, onChange }) {
  const [focus, setFocus] = useState(0)
  const [pendingVariant, setPendingVariant] = useState('graded')
  const [message, setMessage] = useState('')
  const anger = moods.find(mood => mood.family === 'anger')
  const variant = anger?.variant ?? pendingVariant
  const selected = MOOD_FAMILIES.map(family => moods.find(mood => mood.family === family.id)).filter(Boolean)
  const word = (family, intensity) => wheelWord(family, intensity, family === 'anger' ? variant : 'graded')
  const change = (family, patch) => {
    if (disabled) return
    onChange(updateWheelMood(moods, family, patch))
  }
  const choose = (index, intensity) => {
    setFocus(index)
    change(MOOD_FAMILIES[index].id, { intensity, ...(MOOD_FAMILIES[index].id === 'anger' ? { variant } : {}) })
  }
  const cells = [], labels = [], dots = []
  MOOD_FAMILIES.forEach((family, index) => {
    const angle = -90 + index * 60, mood = moods.find(item => item.family === family.id)
    for (let intensity = 1; intensity <= 3; intensity++) {
      cells.push(h('path', { key: `${family.id}/${intensity}`, d: sectorPath(radii[intensity - 1], radii[intensity], angle - 30, angle + 30), fill: family.color, fillOpacity: mood?.intensity === intensity ? 0.36 : [0, 0.09, 0.16, 0.23][intensity], stroke: 'var(--dsw-alias-bg-base,#fff)', strokeWidth: 2 }, h('title', null, word(family.id, intensity))))
      const position = point(centers[intensity] + 8, angle)
      const label = word(family.id, intensity), parts = label.length > 12 && label.includes(' ') ? [label.slice(0, label.lastIndexOf(' ')), label.slice(label.lastIndexOf(' ') + 1)] : [label]
      labels.push(h('text', { key: `${family.id}/${intensity}`, x: position.x, y: position.y + (parts.length > 1 ? -3 : 6), textAnchor: 'middle', className: 'dtv-wheel-word' }, parts.map((part, index) => h('tspan', { key: index, x: position.x, dy: index ? 17 : 0 }, part))))
    }
    const position = point(267, angle)
    labels.push(h('text', { key: family.id, x: position.x, y: position.y + 8, textAnchor: 'middle', className: 'dtv-wheel-label' }, familyName(family.id)))
    if (mood) {
      const position = point(centers[mood.intensity] - 20, angle - 20)
      dots.push(h('circle', { key: family.id, 'data-mood-family': family.id, cx: position.x, cy: position.y, r: 8, fill: 'var(--dsw-alias-bg-base,#fff)', stroke: family.color, strokeWidth: 3, pointerEvents: 'none' }))
    }
  })
  return h('section', { className: 'dtv-mood-wheel', 'aria-label': t('personality.wheel.title') },
    h('style', null, css),
    h('p', { className: 'dcc-note' }, t('personality.wheel.help')),
    h('div', { className: 'dtv-mood-wheel-selected', role: 'status' }, selected.length ? selected.map(mood => h('span', { key: mood.family }, wheelWord(mood.family, mood.intensity, mood.variant), ' · ', t('personality.wheel.level.' + mood.intensity))) : t('personality.wheel.empty')),
    h('div', { className: 'dtv-mood-wheel-figure' },
      h('svg', { className: 'dtv-mood-wheel-svg', viewBox: '0 0 600 600', role: 'img', tabIndex: disabled ? -1 : 0, 'aria-label': t('personality.wheel.keyboard', { family: familyName(MOOD_FAMILIES[focus].id) }), 'aria-disabled': disabled, onClick: event => {
        if (disabled) return
        const box = event.currentTarget.getBoundingClientRect(), x = (event.clientX - box.left) * 600 / box.width - 300, y = (event.clientY - box.top) * 600 / box.height - 300, radius = Math.hypot(x, y)
        if (radius < 54 || radius > 232) return
        const angle = (Math.atan2(y, x) * 180 / Math.PI + 480) % 360
        choose(Math.floor(angle / 60), radius < 113 ? 1 : radius < 172 ? 2 : 3)
      }, onKeyDown: event => {
        if (disabled || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Delete', 'Backspace'].includes(event.key)) return
        event.preventDefault()
        if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) { setFocus(event.key === 'Home' ? 0 : event.key === 'End' ? 5 : (focus + (event.key === 'ArrowRight' ? 1 : 5)) % 6); return }
        const intensity = moods.find(mood => mood.family === MOOD_FAMILIES[focus].id)?.intensity ?? 0
        choose(focus, event.key === 'ArrowUp' ? Math.min(3, intensity + 1) : ['Delete', 'Backspace'].includes(event.key) ? 0 : Math.max(0, intensity - 1))
      } }, cells, labels, dots),
      h('button', { type: 'button', className: 'dtv-mood-wheel-center', onClick: () => setMessage(t('personality.wheel.centerHelp')) }, t('personality.wheel.center'))),
    message && h('p', { className: 'dcc-note', role: 'status' }, message),
    h('button', { type: 'button', className: 'dcc-button', disabled: disabled || selected.length === 0, onClick: () => onChange(preserveMoodEntries(moods.filter(mood => !mood.family))) }, t('personality.wheel.clear')),
    ...MOOD_FAMILIES.map((family, index) => {
      const mood = moods.find(item => item.family === family.id)
      return h('div', { key: family.id, className: 'dtv-mood-wheel-row' },
        h('div', { className: 'dtv-mood-wheel-title' }, h('strong', null, familyName(family.id)), h('button', { type: 'button', className: 'dcc-button', disabled: disabled || !mood, 'aria-label': t('personality.wheel.clearItem', { family: familyName(family.id) }), onClick: () => change(family.id, { intensity: 0 }) }, t('personality.wheel.clearAction'))),
        family.id === 'anger' && h('label', { className: 'dcc-field' }, t('personality.wheel.nuance'), h('select', { className: 'dcc-select', value: variant, disabled, onChange: event => {
          setPendingVariant(event.target.value)
          if (anger) change('anger', { variant: event.target.value })
        } }, ...['graded', 'unfair', 'blocked'].map(value => h('option', { key: value, value }, t('personality.wheel.variant.' + value))))),
        h('div', { className: 'dtv-mood-wheel-options', role: 'radiogroup', 'aria-label': familyName(family.id) }, ...[1, 2, 3].map(intensity => h('label', { key: intensity, className: 'dtv-mood-wheel-option' },
          h('input', { type: 'radio', name: `mood-wheel-${family.id}`, checked: mood?.intensity === intensity, disabled, 'aria-label': t('personality.wheel.choose', { word: word(family.id, intensity), level: t('personality.wheel.level.' + intensity) }), onChange: () => choose(index, intensity) }),
          h('span', null, word(family.id, intensity), h('small', null, t('personality.wheel.level.' + intensity)))))),
        mood && h(MoodReason, { key: family.id, mood, disabled, onChange: reason => change(family.id, { reason }) }))
    }))
}
