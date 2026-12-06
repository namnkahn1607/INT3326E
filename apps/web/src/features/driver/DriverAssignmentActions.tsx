import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../../api/client'
import { respondToAssignment, type AssignmentDecision, type PendingAssignment } from '../../api/endpoints/driver-assignments'
import { Icon } from '../../components/ui/Icon'
import { driverShipmentError } from './driver-shipment-error'

export function DriverAssignmentActions({ assignment, onResolved }: {
  assignment: PendingAssignment
  onResolved: (decision: AssignmentDecision | 'closed') => void
}) {
  const availableMs = Date.parse(assignment.expiresAt) - Date.parse(assignment.serverNow)
  const [remaining, setRemaining] = useState(Math.max(0, Math.ceil(availableMs / 1000)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)

  useEffect(() => {
    const deadline = performance.now() + availableMs
    const refresh = () => setRemaining(Math.max(0, Math.ceil((deadline - performance.now()) / 1000)))
    refresh()
    const timer = window.setInterval(refresh, 250)
    return () => window.clearInterval(timer)
  }, [availableMs])

  useEffect(() => () => request.current?.abort(), [])

  async function respond(decision: AssignmentDecision) {
    if (request.current || remaining === 0) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    try {
      await respondToAssignment(assignment.offerId, decision, controller.signal)
      if (!controller.signal.aborted) onResolved(decision)
    } catch (cause) {
      if (!controller.signal.aborted) {
        if (cause instanceof ApiError && [403, 404, 409].includes(cause.status)) onResolved('closed')
        else setError(driverShipmentError(cause))
      }
    } finally {
      request.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <div className="driver-assignment-actions" aria-busy={busy}>
    <p className="driver-offer-timer" role="timer" data-expired={remaining === 0 || undefined}>
      <Icon name="clock" />
      <span>{remaining > 0 ? `Còn ${remaining} giây để phản hồi` : 'Đã hết thời gian phản hồi'}</span>
    </p>
    <div className="driver-offer-buttons">
      <button type="button" className="btn btn-primary" disabled={busy || remaining === 0}
        onClick={() => void respond('ACCEPTED')}>Chấp nhận</button>
      <button type="button" className="btn btn-outline" disabled={busy || remaining === 0}
        onClick={() => void respond('REJECTED')}>Từ chối</button>
    </div>
    {error && <p className="driver-offer-error" role="alert">{error}</p>}
  </div>
}
