import { isApiV1Path } from '../../identity.js'
import { readJson, sendArtifact, sendJson } from '../../character/src/card-http.js'
export const isMoodApiPath = url => isApiV1Path(url, 'personality-mood')
export function moodApi(cards, moods, notify, { replies, sessionFor = () => null, isRunning = () => false } = {}) {
  return async (req, res) => {
    try {
      if (!['POST', 'GET'].includes(req.method)) return sendJson(res, 405, { ok: false })
      const writing = req.method === 'POST'
      const params = new URL(req.url, 'http://localhost').searchParams
      const body = writing ? await readJson(req, 2 * 1024 * 1024 + 8192, { label: 'Personality mood' }) : {}
      const sessionId = writing ? body.sessionId : params.get('sessionId')
      const id = cards.selectedSummary(sessionId)?.id
      if (!id) return sendJson(res, 404, { ok: false, error: { code: 'NO_PERSONALITY', message: 'No active personality' } })
      if ((writing && body.personalityId !== id) || (!writing && params.has('personalityId') && params.get('personalityId') !== id)) {
        return sendJson(res, 409, { ok: false, error: { code: 'PERSONALITY_CHANGED', message: 'The selected personality changed' } })
      }
      if (!writing && params.get('export') === '1') {
        if (params.has('resourceId') || params.has('expectedRevision')) {
          const state = moods.read(id, sessionId)
          if ((params.has('resourceId') && params.get('resourceId') !== state.resourceId)
            || (params.has('expectedRevision') && params.get('expectedRevision') !== String(state.revision))) {
            return sendJson(res, 409, { ok: false, error: { code: 'MOOD_REVISION_CONFLICT', message: 'The bound mood changed. Refresh and retry.' } })
          }
        }
        const resource = moods.exportResource(id, sessionId)
        return sendArtifact(res, 200, { body: JSON.stringify(resource), mediaType: 'application/json; charset=utf-8', fileName: (resource.name || 'mood') + '.mood.json' })
      }
      const changingReply = writing && Object.hasOwn(body, 'skipNextReply')
      const session = replies ? sessionFor(sessionId) : null
      if (changingReply) {
        if (!replies || !session) return sendJson(res, 409, { ok: false, error: { code: 'MOOD_REPLY_SESSION_UNAVAILABLE', message: 'Open the native session before changing its next-reply setting.' } })
        if (['mood', 'moods', 'automatic', 'assessmentModel', 'action'].some(key => Object.hasOwn(body, key))) throw new TypeError('Change the next-reply setting separately from mood settings')
        if (isRunning(sessionId)) return sendJson(res, 409, { ok: false, error: { code: 'MOOD_REPLY_ACTIVE', message: 'Change the next-reply setting after the current reply finishes.' } })
        replies.change(session, id, body)
      }
      let state
      if (!writing || changingReply) state = moods.read(id, sessionId)
      else if (body.action === 'bind') state = moods.bind(id, sessionId, body)
      else if (body.action === 'import') state = moods.importResource(id, sessionId, body)
      else if (body.action === undefined) state = moods.change(id, sessionId, body)
      else throw new TypeError('Unknown mood action')
      if (writing) notify()
      return sendJson(res, 200, { ok: true, ...state, resources: moods.listResources(), ...(replies && session ? { reply: replies.view(session, id) } : {}) })
    } catch (error) {
      return sendJson(res, error.status || (error instanceof TypeError ? 400 : 500), { ok: false, error: { code: error.code || 'PERSONALITY_MOOD_ERROR', message: error.message } })
    }
  }
}
