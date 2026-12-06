import { randomUUID } from 'node:crypto'
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { trackingFixtures, locationState } from './tracking-read.mjs'

const id = /^sh_[0-7][0-9A-HJKMNP-TV-Z]{25}$/
const userId = /^usr_[0-7][0-9A-HJKMNP-TV-Z]{25}$/
const roles = ['CUSTOMER', 'ADMIN', 'DRIVER']

export function newTrackingManifest(count = 500, now = new Date()) {
  if (!Number.isSafeInteger(count) || count < 1 || count > 500) throw new Error('Count must be between 1 and 500')
  const batch = `LT04-${now.toISOString().replace(/[^0-9]/g, '')}-${randomUUID().slice(0, 8)}`
  return { version: 1, batch, createdAt: now.toISOString(), rows: Array.from({ length: count }, (_, index) => ({
    key: randomUUID(), payload: {
      pickupAddress: `${batch} simulated pickup ${index + 1}, Ha Noi`,
      pickupLocation: { lat: 21.0378, lng: 105.7829 },
      dropoffAddress: `${batch} simulated dropoff ${index + 1}, Ha Noi`,
      dropoffLocation: { lat: 21.0061 + index % 20 * .0001, lng: 105.8431 },
      recipientName: `LT04 SIMULATION ${index + 1}`, recipientPhone: '0900000000',
      notes: `${batch}; SIMULATED LOAD TEST ONLY; no real delivery or phone contact`,
    },
  })) }
}

export async function savePrivateJson(path, value) {
  await mkdir(dirname(path), { recursive: true })
  const temporary = path + '.tmp'
  await writeFile(temporary, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 })
  await rename(temporary, path)
}

export function trackingApi(base, sessions, fetcher = fetch) {
  const url = new URL(base)
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || !/^\/v1\/?$/.test(url.pathname)) throw new Error('Invalid API base')
  const root = url.href.replace(/\/$/, '')
  return async (role, path, body, key) => {
    if (!roles.includes(role) || typeof sessions[role]?.token !== 'string') throw new Error(`Missing ${role} session`)
    const headers = { Authorization: `Bearer ${sessions[role].token}` }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (key) headers['Idempotency-Key'] = key
    let response
    try { response = await fetcher(root + path, { method: body === undefined ? 'GET' : 'POST', headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(15000), redirect: 'error' }) }
    catch { throw new Error(`API ${role} request has uncertain outcome; resume with the same manifest`) }
    if (response.status !== (path === '/shipments' && body !== undefined ? 201 : 200)) throw new Error(`API ${role} HTTP ${response.status}; preserve manifest and resolve before retry`)
    try { return await response.json() } catch { throw new Error('Invalid API JSON; preserve manifest before retry') }
  }
}

export async function prepareTracking(manifest, api, checkpoint, onProgress = () => {}) {
  if (manifest.version !== 1 || !/^LT04-/.test(manifest.batch) || !manifest.rows?.length) throw new Error('Invalid LT04 manifest')
  for (const role of roles) {
    const account = await api(role, '/auth/me')
    if (account.role !== role) throw new Error(`Unexpected ${role} role`)
  }
  if (!manifest.driverId) {
    const assigned = await api('DRIVER', '/shipments?limit=1')
    const driver = assigned.data?.[0]?.driverId
    if (!userId.test(driver)) throw new Error('Driver business ID unavailable; choose a provisioned test Driver with an existing assigned order')
    manifest.driverId = driver
    await checkpoint(manifest)
  }
  for (let index = 0; index < manifest.rows.length; index++) {
    const row = manifest.rows[index]
    if (!row.shipmentId) {
      // Past the replay window, a timed-out Create cannot safely be sent again.
      if (Date.now() - Date.parse(manifest.createdAt) >= 24 * 3600_000) throw new Error('Create replay window expired; reconcile the batch manually')
      const created = await api('CUSTOMER', '/shipments', row.payload, row.key)
      if (!id.test(created.id)) throw new Error('Invalid created shipment ID')
      row.shipmentId = created.id
      await checkpoint(manifest)
    }
    let shipment = await api('CUSTOMER', `/shipments/${row.shipmentId}`)
    if (shipment.id !== row.shipmentId || shipment.notes !== row.payload.notes ||
      shipment.recipientName !== row.payload.recipientName || !userId.test(shipment.customerId) ||
      manifest.customerId && shipment.customerId !== manifest.customerId) throw new Error('Manifest ownership/payload mismatch; no transition sent')
    manifest.customerId ??= shipment.customerId
    if (shipment.status === 'CREATED') shipment = await api('ADMIN', `/shipments/${row.shipmentId}/assign`, { driverId: manifest.driverId })
    if (shipment.driverId !== manifest.driverId) throw new Error('Assigned Driver differs from manifest; no pickup sent')
    if (shipment.status === 'ASSIGNED') shipment = await api('DRIVER', `/shipments/${row.shipmentId}/pickup`, {})
    if (shipment.status !== 'PICKED_UP') throw new Error('Test shipment is not PICKED_UP; no terminal transition sent')
    row.ready = true
    row.trackingNumber = shipment.trackingNumber
    await checkpoint(manifest)
    onProgress({ ready: index + 1, total: manifest.rows.length })
  }
  return manifest
}

export async function verifyTracking(manifest, api) {
  const ids = manifest.rows.map(row => row.shipmentId)
  if (ids.some(value => !id.test(value)) || new Set(ids).size !== ids.length) throw new Error('Tracking IDs must be present and unique')
  const states = { fresh: 0, stale: 0, missing: 0, hidden: 0 }
  for (const shipmentId of ids) {
    const tracking = await api('CUSTOMER', `/shipments/${shipmentId}/tracking`)
    const state = locationState(tracking, shipmentId)
    if (!state || state === 'hidden' || tracking.status !== 'PICKED_UP' || tracking.driverId !== manifest.driverId) throw new Error('Tracking fixture is not an active, valid batch shipment')
    states[state]++
  }
  return { checkedAt: new Date().toISOString(), count: ids.length, uniqueShipments: ids.length,
    distinctCustomers: 1, distinctDrivers: 1, states, fullDataset: ids.length === 500 }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const folder = resolve('.vitest/lt04'), manifestPath = folder + '/manifest.json'
    const sessions = JSON.parse(await readFile(folder + '/sessions.json', 'utf8'))
    const api = trackingApi(process.env.BASE_URL || 'https://backend-service-wcvss3dnxa-as.a.run.app/v1', sessions)
    let manifest
    try { manifest = JSON.parse(await readFile(manifestPath, 'utf8')) }
    catch (error) { if (error.code !== 'ENOENT') throw error; manifest = newTrackingManifest(Number(process.env.LT04_ORDER_COUNT || 500)); await savePrivateJson(manifestPath, manifest) }
    const preflight = process.argv.includes('--verify')
    if (!preflight) await prepareTracking(manifest, api, value => savePrivateJson(manifestPath, value), count => console.log(JSON.stringify(count)))
    const readiness = await verifyTracking(manifest, api)
    await savePrivateJson(folder + '/readiness.json', readiness)
    const fixtures = manifest.rows.map(row => ({ shipmentId: row.shipmentId, token: sessions.CUSTOMER.token }))
    trackingFixtures(fixtures, { warmupSeconds: 60, durationSeconds: 600, timeoutMs: 5000 })
    await savePrivateJson(folder + '/tracking-fixtures.json', fixtures)
    console.log(JSON.stringify(readiness))
  } catch (error) { console.error(error instanceof SyntaxError ? 'Invalid local JSON' : error.message); process.exitCode = 1 }
}
