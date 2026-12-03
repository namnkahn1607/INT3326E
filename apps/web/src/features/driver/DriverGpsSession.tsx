import type { GpsLocationRequest } from '@parcelflow/types'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Outlet } from 'react-router'
import { ApiError } from '../../api/client'
import { sendLocation } from '../../api/endpoints/locations'
import { getShipments } from '../../api/endpoints/shipments'
import { Icon } from '../../components/ui/Icon'
import type { Coordinates, ShipmentResponse } from '../../types/shipment-api'
import { useAuth } from '../auth/useAuth'
import { GpsDeliveryQueue, INITIAL_GPS_DELIVERY } from './gps-delivery'
import { isGpsTimestampInWindow, MAX_GPS_SAMPLE_AGE_MS } from './gps-sample'
import { startGpsSampling } from './gps-sampling'

const ACTIVE_ORDERS_REFRESH_MS = 30_000
const ACTIVE_ORDERS_CONFIRMATION_MS = 2 * ACTIVE_ORDERS_REFRESH_MS
const PERMISSION_REQUIRED = 'Chưa được cấp quyền vị trí. Hãy cho phép ParcelFlow dùng vị trí trong cài đặt trình duyệt rồi thử lại.'
const RESUME_AUTOMATICALLY = { skipPermissionCheck: false }

type DriverShipmentObserver = (shipment: ShipmentResponse, confirmedPickup?: boolean) => void

export interface DriverGpsOutlet {
  observeShipment: DriverShipmentObserver
  gpsPanel: ReactNode
  getDirectionsOrigin: (shipmentId: string) => Coordinates | null
}

export function DriverGpsSession() {
  const { user, token } = useAuth()
  return user?.role === 'DRIVER' ? <DriverGps key={user.id} token={token} /> : <Outlet />
}

function DriverGps({ token }: { token: string | null }) {
  const [activeSession, setActiveSession] = useState<number | false | null>(null)
  const [confirmationExpired, setConfirmationExpired] = useState(false)
  const [lookupError, setLookupError] = useState(false)
  const [attempt, setAttempt] = useState(RESUME_AUTOMATICALLY)
  const [positionError, setPositionError] = useState<string | null>(null)
  const [warning, setWarning] = useState<string | null>(null)
  const [retryingPosition, setRetryingPosition] = useState(false)
  const [delivery, setDelivery] = useState(INITIAL_GPS_DELIVERY)
  const activeIds = useRef(new Set<string>())
  const confirmedUntil = useRef(0)
  const confirmationTimer = useRef<number | undefined>(undefined)
  const sessionNumber = useRef(0)
  const reading = useRef<AbortController | null>(null)
  const queue = useRef<GpsDeliveryQueue | null>(null)
  const stopSampling = useRef<(() => void) | null>(null)
  const samplingStarted = useRef(false)
  const canSend = useRef(false)
  const waitingForOnlineCheck = useRef(false)
  const progress = useRef({ sequence: 0, lastTimestamp: -Infinity })
  const latestSample = useRef<GpsLocationRequest | null>(null)
  const accountToken = useRef(token)

  useEffect(() => { accountToken.current = token }, [token])

  const hasFreshConfirmation = useCallback(() => Date.now() < confirmedUntil.current, [])

  const confirmActive = useCallback(() => {
    window.clearTimeout(confirmationTimer.current)
    confirmedUntil.current = Date.now() + ACTIVE_ORDERS_CONFIRMATION_MS
    setConfirmationExpired(false)
    confirmationTimer.current = window.setTimeout(() => {
      confirmedUntil.current = 0
      queue.current?.suspend()
      setConfirmationExpired(true)
    }, ACTIVE_ORDERS_CONFIRMATION_MS)
  }, [])

  const updateActive = useCallback((ids: Set<string>) => {
    const wasActive = activeIds.current.size > 0
    activeIds.current = ids
    if (ids.size > 0) {
      if (!wasActive) setActiveSession(++sessionNumber.current)
      return
    }
    confirmedUntil.current = 0
    window.clearTimeout(confirmationTimer.current)
    setConfirmationExpired(false)
    if (wasActive) {
      stopSampling.current?.()
      queue.current?.dispose()
      setAttempt(RESUME_AUTOMATICALLY)
      setPositionError(null)
      setWarning(null)
      latestSample.current = null
      setRetryingPosition(false)
      setDelivery(INITIAL_GPS_DELIVERY)
    }
    setActiveSession(false)
  }, [])

  const refreshActive = useCallback(async () => {
    reading.current?.abort()
    const controller = new AbortController()
    reading.current = controller
    const { signal } = controller
    const ids = new Set<string>()
    let cursor: string | undefined
    try {
      do {
        const page = await getShipments({ status: 'PICKED_UP', limit: 100, cursor }, signal)
        if (signal.aborted) return
        for (const shipment of page.data) {
          if (shipment.status === 'PICKED_UP') ids.add(shipment.id)
        }
        cursor = page.pagination.nextCursor ?? undefined
      } while (cursor)
      if (ids.size > 0) confirmActive()
      updateActive(ids)
      setLookupError(false)
      if (navigator.onLine !== false) {
        waitingForOnlineCheck.current = false
        if (canSend.current) queue.current?.setRunning(true)
      }
    } catch (cause) {
      if (signal.aborted) return
      if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403 || cause.code === 'USER_NOT_PROVISIONED')) {
        updateActive(new Set())
      }
      setLookupError(true)
    }
  }, [confirmActive, updateActive])

  useEffect(() => {
    const refresh = () => { void refreshActive() }
    const pauseSending = () => {
      waitingForOnlineCheck.current = true
      queue.current?.setRunning(false)
    }
    window.addEventListener('focus', refresh)
    window.addEventListener('online', refresh)
    window.addEventListener('offline', pauseSending)
    refresh()
    return () => {
      reading.current?.abort()
      window.clearTimeout(confirmationTimer.current)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('online', refresh)
      window.removeEventListener('offline', pauseSending)
    }
  }, [refreshActive])

  useEffect(() => {
    if (!activeSession) return
    const timer = window.setInterval(() => { void refreshActive() }, ACTIVE_ORDERS_REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [activeSession, refreshActive])

  useEffect(() => {
    if (!activeSession) return
    if (navigator.onLine === false) waitingForOnlineCheck.current = true
    // The queue is tied to this account even if the global auth reader changes.
    const deliveryQueue = new GpsDeliveryQueue(setDelivery,
      (sample, signal) => sendLocation(sample, signal, accountToken.current), hasFreshConfirmation)
    queue.current = deliveryQueue
    return () => { deliveryQueue.dispose(); queue.current = null }
  }, [activeSession, hasFreshConfirmation])

  useEffect(() => {
    if (!activeSession || confirmationExpired) return
    let live = true
    let stop: (() => void) | undefined
    const cancel = () => {
      live = false
      stop?.()
      samplingStarted.current = false
      canSend.current = false
      queue.current?.setRunning(false)
    }
    stopSampling.current = cancel

    async function start() {
      if (!window.isSecureContext || !navigator.geolocation) {
        setPositionError('Không thể dùng định vị trên trình duyệt này. Hãy mở app qua HTTPS hoặc localhost.')
        return
      }
      if (!attempt.skipPermissionCheck) {
        const permission = await navigator.permissions?.query({ name: 'geolocation' }).catch(() => undefined)
        if (!live) return
        if (permission?.state === 'denied') {
          setPositionError(PERMISSION_REQUIRED)
          return
        }
      }
      setPositionError(null)
      setWarning(null)
      setRetryingPosition(false)
      samplingStarted.current = true
      stop = startGpsSampling({
        immediate: true, progress: progress.current,
        onSample(sample) {
          if (!hasFreshConfirmation()) return
          latestSample.current = sample
          canSend.current = true
          if (!waitingForOnlineCheck.current) queue.current?.setRunning(true)
          queue.current?.enqueue(sample)
        },
        onWarning(message) {
          setRetryingPosition(false)
          setWarning(message)
        },
        onPositionRetry() {
          setWarning(null)
          setRetryingPosition(true)
        },
        onStop(code) {
          samplingStarted.current = false
          setRetryingPosition(false)
          if (code !== undefined) {
            canSend.current = false
            queue.current?.setRunning(false)
          }
          setPositionError(code === 1 ? PERMISSION_REQUIRED : code === undefined
            ? 'Đã đạt giới hạn mẫu GPS của phiên. Hãy tải lại app.'
            : 'Chưa lấy được vị trí. Hãy kiểm tra dịch vụ định vị rồi thử lại.')
        },
      })
    }
    void start()
    return () => { cancel(); stopSampling.current = null }
  }, [activeSession, attempt, confirmationExpired, hasFreshConfirmation])

  const retryPosition = useCallback(() => {
    setPositionError(null)
    setWarning(null)
    setRetryingPosition(false)
    setAttempt({ skipPermissionCheck: true })
  }, [])

  const observeShipment = useCallback<DriverShipmentObserver>((shipment, confirmedPickup) => {
    const isActive = shipment.status === 'PICKED_UP'
    if (isActive) confirmActive()
    if (isActive && confirmedPickup && !samplingStarted.current) retryPosition()
    if (activeIds.current.has(shipment.id) === isActive) return
    const ids = new Set(activeIds.current)
    if (isActive) ids.add(shipment.id)
    else ids.delete(shipment.id)
    updateActive(ids)
    void refreshActive()
  }, [confirmActive, refreshActive, retryPosition, updateActive])

  function getDirectionsOrigin(shipmentId: string): Coordinates | null {
    const sample = latestSample.current
    if (!activeIds.current.has(shipmentId) || !samplingStarted.current || !sample ||
      !isGpsTimestampInWindow(Date.parse(sample.clientTimestamp), MAX_GPS_SAMPLE_AGE_MS)) return null
    return { lat: sample.lat, lng: sample.lng }
  }

  const hasActive = typeof activeSession === 'number'
  let status = 'Chưa chia sẻ vị trí'
  if (activeSession === null && !lookupError) status = 'Đang kiểm tra đơn đang giao…'
  else if (hasActive) {
    if (confirmationExpired) status = 'Đã tạm dừng chia sẻ vị trí vì chưa xác nhận được đơn đang giao.'
    else if (positionError) status = 'Đã tạm dừng chia sẻ vị trí'
    else if (!delivery.online) status = 'Đang mất mạng. Mẫu vị trí được giữ tạm để gửi lại.'
    else if (retryingPosition) status = 'Đang thử lại định vị…'
    else if (delivery.error) status = 'Chưa gửi được vị trí mới'
    else if (delivery.lastAccepted) status = 'Đang chia sẻ vị trí'
    else if (delivery.sending) status = 'Đang gửi vị trí…'
    else if (delivery.queuedCount > 0) status = 'Đang chờ gửi vị trí…'
    else status = 'Đang lấy vị trí…'
  }

  const gpsPanel = (
    <section className="driver-panel driver-gps" aria-labelledby="driver-gps-title">
      <div className="driver-panel-title">
        <span className="driver-glyph"><Icon name="pin" /></span>
        <h2 id="driver-gps-title">Trạng thái GPS</h2>
      </div>
      <p className="driver-gps-state" role="status">{status}</p>
      {activeSession === false && !lookupError && <p className="driver-note">Vị trí được chia sẻ tự động khi bạn đang giao hàng.</p>}
      {lookupError && <div className="driver-send-error">
        <p role="alert">Chưa kiểm tra được đơn đang giao.</p>
        {(!hasActive || confirmationExpired) && <button type="button" className="btn btn-outline"
          onClick={() => void refreshActive()}>Thử lại kiểm tra đơn</button>}
      </div>}
      {hasActive && !confirmationExpired && positionError && <div className="driver-send-error">
        <p role="alert">{positionError}</p>
        <button type="button" className="btn btn-outline" onClick={retryPosition}>Thử lại định vị</button>
      </div>}
      {hasActive && warning && !positionError && <p className="driver-note" role="status">{warning}</p>}
      {hasActive && delivery.error && <p className="driver-send-error" role="alert">{delivery.error}</p>}
    </section>
  )
  return <Outlet context={{ observeShipment, gpsPanel, getDirectionsOrigin } satisfies DriverGpsOutlet} />
}
