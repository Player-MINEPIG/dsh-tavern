/** Shared wheel vocabulary. These families are UI choices, not a clinical scale. */
export const MOOD_FAMILIES = Object.freeze([
  { id: 'anger', name: '愤怒', color: '#a9604c', words: ['微恼', '生气', '暴怒'] },
  { id: 'fear', name: '恐惧', color: '#826a91', words: ['有些怕', '害怕', '惊恐'] },
  { id: 'joy', name: '喜悦', color: '#ae7436', words: ['有点高兴', '喜悦', '狂喜'] },
  { id: 'sad', name: '悲伤', color: '#4c7889', words: ['有些难过', '悲伤', '悲痛欲绝'] },
  { id: 'interest', name: '兴趣', color: '#548061', words: ['有点兴趣', '感兴趣', '兴趣浓厚'] },
  { id: 'surprise', name: '惊讶', color: '#8a8a3d', words: ['有些意外', '惊讶', '大吃一惊'] },
].map(family => Object.freeze({ ...family, words: Object.freeze(family.words) })))

export function moodFeeling(family, intensity, variant = 'graded') {
  const item = MOOD_FAMILIES.find(item => item.id === family)
  if (!item || !Number.isInteger(intensity) || intensity < 1 || intensity > 3) throw new TypeError('Invalid mood family or intensity')
  if (variant !== 'graded') {
    if (family !== 'anger' || !['unfair', 'blocked'].includes(variant)) throw new TypeError('Invalid mood variant')
    return variant === 'unfair' ? '愤慨' : '恼火'
  }
  return item.words[intensity - 1]
}

export const moodKey = mood => mood.family || 'legacy:' + mood.feeling
export const MOOD_HALF_LIFE_MS = 4 * 60 * 60 * 1000
export function decayMood(mood, now) {
  const intensity = Math.round(mood.intensity * Math.pow(0.5, Math.max(0, now - mood.updatedAt) / MOOD_HALF_LIFE_MS))
  return intensity > 0 ? { ...mood, intensity, ...(mood.family ? { feeling: moodFeeling(mood.family, intensity, mood.variant) } : {}) } : null
}
