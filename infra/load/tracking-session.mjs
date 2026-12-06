import { createServer } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { resolve } from 'node:path'
import { savePrivateJson } from './tracking-prepare.mjs'

const port = 37641, nonce = randomBytes(32).toString('hex'), sessions = {}
const folder = resolve('.vitest/lt04')
const base = process.env.BASE_URL || 'https://backend-service-wcvss3dnxa-as.a.run.app/v1'
const origin = 'https://int3326e.web.app'
await savePrivateJson(folder + '/broker.json', { port, nonce })
const server = createServer(async (request, response) => {
  response.setHeader('Access-Control-Allow-Origin', origin)
  response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-LT04-Session')
  response.setHeader('Access-Control-Allow-Private-Network', 'true')
  response.setHeader('Cache-Control', 'no-store')
  const send = (status, value) => { response.writeHead(status, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(value)) }
  if (request.headers.origin !== origin || request.headers.host !== `127.0.0.1:${port}`) return send(403, { ok: false })
  if (request.method === 'OPTIONS') { response.writeHead(204); return response.end() }
  const supplied = Buffer.from(request.headers['x-lt04-session'] || '')
  if (supplied.length !== nonce.length || !timingSafeEqual(supplied, Buffer.from(nonce))) return send(403, { ok: false })
  if (request.method !== 'POST' || request.url !== '/session') return send(404, { ok: false })
  try {
    let text = ''
    for await (const chunk of request) { text += chunk; if (text.length > 16000) throw new Error('Body limit') }
    const { token, role } = JSON.parse(text)
    if (!['CUSTOMER', 'ADMIN', 'DRIVER'].includes(role) || typeof token !== 'string') return send(400, { ok: false })
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString())
    if (claims.aud !== 'int3326e' || claims.iss !== 'https://securetoken.google.com/int3326e' || claims.role !== role) return send(400, { ok: false })
    const upstream = await fetch(base + '/auth/me', { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000), redirect: 'error' })
    if (upstream.status !== 200 || (await upstream.json()).role !== role) return send(403, { ok: false })
    sessions[role] = { token }
    await savePrivateJson(folder + '/sessions.json', sessions)
    console.log(JSON.stringify({ connected: role, expiresAt: new Date(claims.exp * 1000).toISOString() }))
    send(200, { ok: true, role })
  } catch { send(400, { ok: false }) }
})
server.listen(port, '127.0.0.1', () => console.log(`LT04 local session collector ready on 127.0.0.1:${port}; no token output`))
process.once('SIGINT', () => server.close())
