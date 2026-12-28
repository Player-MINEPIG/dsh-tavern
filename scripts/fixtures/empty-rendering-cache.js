// Offline browser fixtures mount the card UI without a Host. Supply only the
// cold-start cache reads, before the card modules initialize their budgets.
import { API_V1 } from '../../packages/identity.js'

const root = API_V1 + '/rendering-cache'
const fetch = globalThis.fetch
globalThis.fetch = async (url, options = {}) => {
  if ((options.method ?? 'GET') === 'GET' && typeof url === 'string' && url.startsWith(root + '/')) {
    const { pathname, searchParams } = new URL(url, location.href)
    if (pathname === root + '/opening' || (pathname === root + '/graphs' && searchParams.has('owner'))) {
      return Response.json({ ok: true, value: { generation: 0 } })
    }
    if (pathname === root + '/graphs') {
      return Response.json({ ok: true, value: { graphs: [], sources: [] } })
    }
  }
  return fetch(url, options)
}
