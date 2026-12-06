import { useEffect, useState } from 'react'
import { requestShipmentQuote, type ShipmentQuote } from '../../api/endpoints/pricing'
import type { CreateShipmentPayload } from '../../types/shipment-api'
import { ApiError } from '../../api/client'

interface Result { key: string; quote?: ShipmentQuote; error?: unknown }
export function useAutomaticShipmentQuote(payload: string | undefined, userId: string | undefined, paused: boolean) {
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<Result>()
  const key = JSON.stringify([userId, payload, revision])
  useEffect(() => {
    if (!userId || !payload || paused) return
    const controller = new AbortController()
    let expiry: ReturnType<typeof setTimeout> | undefined
    const timer = setTimeout(() => {
      requestShipmentQuote(JSON.parse(payload) as CreateShipmentPayload, controller.signal).then(quote => {
        if (controller.signal.aborted) return
        const remaining = Date.parse(quote.expiresAt) - Date.now()
        if (remaining <= 0) { setResult({ key, error: new ApiError(409, 'QUOTE_EXPIRED') }); return }
        setResult({ key, quote })
        expiry = setTimeout(() => setRevision(value => value + 1), remaining)
      }).catch(error => { if (!controller.signal.aborted) setResult({ key, error }) })
    }, 1200)
    return () => { clearTimeout(timer); clearTimeout(expiry); controller.abort() }
  }, [key, userId, payload, paused])
  const current = result?.key === key ? result : undefined
  return { quote: current?.quote ?? null, error: current?.error ?? null,
    loading: !!userId && !!payload && !current && !paused,
    refresh: () => setRevision(value => value + 1) }
}
