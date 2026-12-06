import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const requireApi = createRequire(resolve(process.cwd(), '../api/package.json'))
requireApi('reflect-metadata')
const { Test } = requireApi('@nestjs/testing')
const { PGlite } = requireApi('@electric-sql/pglite')
const { AppModule } = requireApi('./dist/app.module.js')
const { configureApp } = requireApi('./dist/config/app.config.js')
const { FIREBASE_AUTH } = requireApi('./dist/modules/auth/providers/firebase-auth.provider.js')
const { USER_DATABASE } = requireApi('./dist/modules/users/user-database.provider.js')
const { AUTO_DISPATCH_RUNTIME, AutoDispatchService } = requireApi('./dist/modules/auto-dispatch/auto-dispatch.service.js')
const { DRIVER_SINGLE_SESSION_ENABLED } = requireApi('./dist/modules/driver-sessions/driver-sessions.service.js')
const { PRICING_REQUIRED } = requireApi('./dist/modules/pricing/pricing.service.js')
const { RoadDistanceService } = requireApi('./dist/modules/pricing/road-distance.service.js')

export const userId = n => 'usr_' + String(n).padStart(26, '0')
const users = {
  customer: [1, 'CUSTOMER'], other: [2, 'CUSTOMER'],
  driver1: [3, 'DRIVER'], driver2: [4, 'DRIVER'], admin: [5, 'ADMIN'],
}

export async function startServer(autoDispatch = false) {
  const database = new PGlite()
  let app
  let failAssignment = false
  let registrationClaims = {}
  const registrationUid = 'register-customer', registrationEmail = 'register@customer.test'
  let tail = Promise.resolve()
  async function acquire() {
    const previous = tail
    let release
    tail = new Promise(resolve => { release = resolve })
    await previous
    return release
  }
  const query = async (sql, params = []) => {
    const release = await acquire()
    try { return await database.query(sql, params) } finally { release() }
  }
  const adapter = {
    query,
    end: async () => {},
    connect: async () => {
      const release = await acquire()
      return { query: (sql, params = []) => {
        if (failAssignment && sql.startsWith('INSERT INTO auto_dispatch_offers')) {
          failAssignment = false
          throw new Error('Isolated assignment write failure')
        }
        return database.query(sql, params)
      }, release }
    },
  }
  try {
    const sql = await readFile(resolve(process.cwd(), '../../packages/database/sql/001-create-shipment.sql'), 'utf8')
    await database.exec(sql)
    await database.exec(`CREATE TABLE current_locations (
      "driverId" text PRIMARY KEY REFERENCES users(id), lat double precision,
      lng double precision, "receivedAt" timestamptz, "clientTimestamp" timestamptz
    )`)
    for (const file of ['003-auto-dispatch.sql', '005-manual-dispatch-offers.sql', '003-customer-account.sql', '004-customer-profile-settings.sql', '009-shipment-pricing.sql']) {
      await database.exec(await readFile(resolve(process.cwd(), '../../packages/database/sql', file), 'utf8'))
    }
    for (const [uid, [n, role]] of Object.entries(users)) {
      await query('INSERT INTO users (id,"firebaseUid",email,name,role) VALUES ($1,$2,$3,$4,$5)',
        [userId(n), uid, `${uid}@example.com`, uid, role])
    }
    const claims = token => {
      if (token === 'register-unassigned') return { uid: registrationUid, email: registrationEmail }
      if (token === registrationUid) return { uid: registrationUid, email: registrationEmail, ...registrationClaims }
      if (!Object.hasOwn(users, token)) throw new Error('Invalid test identity')
      return { uid: token, role: users[token][1] }
    }
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(FIREBASE_AUTH).useValue({
        verifyIdToken: async token => claims(token),
        getUser: async uid => uid === registrationUid
          ? { disabled: false, email: registrationEmail, customClaims: registrationClaims }
          : { disabled: false, customClaims: { role: claims(uid).role } },
        setCustomUserClaims: async (uid, value) => { if (uid !== registrationUid) throw new Error('Unexpected registration identity'); registrationClaims = value },
      }).overrideProvider(USER_DATABASE).useValue(adapter)
      .overrideProvider(PRICING_REQUIRED).useValue(false)
      .overrideProvider(RoadDistanceService).useValue({ distance: async () => 2500, source: 'GOOGLE_ROUTES_DRIVE', monthlyLimit: 8000,
        route: async (origin, destination) => ({ distanceMeters: 2500, durationSeconds: 300, points: [origin, destination] }) })
      .overrideProvider(AUTO_DISPATCH_RUNTIME).useValue(autoDispatch)
      .overrideProvider(DRIVER_SINGLE_SESSION_ENABLED).useValue(false).compile()
    app = module.createNestApplication({ logger: false })
    configureApp(app)
    await app.listen(0, '127.0.0.1')
    if (autoDispatch) app.get(AutoDispatchService).onModuleDestroy()
    return {
      base: `${await app.getUrl()}/v1`,
      query,
      failNextAssignment: () => { failAssignment = true },
      reset: async () => {
        failAssignment = false
        await query('TRUNCATE shipment_pricing, shipment_quotes, auto_dispatch_offers, auto_dispatch_decisions, driver_dispatch_availability, idempotency_requests, notification_read_receipts, customer_default_addresses, customer_profile_settings, notifications, shipment_status_events, shipments')
        await query('UPDATE shipment_routing_budget SET "nextAllowedAt"=\'epoch\', period=\'\', requests=0')
        if (autoDispatch) {
          await query('UPDATE auto_dispatch_policy SET enabled=false,"updatedByUserId"=NULL,"cursorCreatedAt"=NULL,"cursorShipmentId"=NULL')
          await query('DELETE FROM current_locations')
        }
        await query('DELETE FROM users WHERE "firebaseUid" = $1', [registrationUid])
        registrationClaims = {}
      },
      close: async () => { try { await app.close() } finally { await database.close() } },
    }
  } catch (error) {
    try { await app?.close() } finally { await database.close() }
    throw error
  }
}
